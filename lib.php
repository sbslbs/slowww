<?php
declare(strict_types=1);
if (!defined('DL')) { http_response_code(404); exit; }

const VERSION = '0.4.0';
const DEFAULT_REPO = '';   // e.g. 'yourname/slowww' — used when Settings → Updates is empty
const DATA_DIR = __DIR__ . '/data';
const STATE_FILE = DATA_DIR . '/state.php';
const GUARD = "<?php http_response_code(404); exit; ?>\n";

/* ---------------- storage ---------------- */

/** Uses the timezone chosen in Settings; otherwise the server's default. */
function apply_timezone(array $s): void {
    $tz = (string)($s['settings']['timezone'] ?? '');
    if ($tz !== '' && in_array($tz, timezone_identifiers_list(), true)) date_default_timezone_set($tz);
}

function defaults(): array {
    return [
        'auth' => ['hash' => '', 'tokens' => [], 'cron' => bin2hex(random_bytes(16))],
        'secrets' => ['yt' => '', 'claude' => '', 'gh' => ''],
        'settings' => [
            'budget' => 60, 'hardStop' => false, 'minDur' => 4, 'maxAge' => 21, 'feedSize' => 15,
            'discoverSize' => 12, 'model' => 'claude-sonnet-5-5', 'myChannel' => '', 'interests' => '', 'timezone' => '', 'updateRepo' => '',
        ],
        'channels' => [], 'ignoredSubs' => [], 'watchlist' => [],
        'learn' => [],
        'watched' => [], 'dismissed' => [], 'pos' => [], 'started' => [], 'learnLog' => [], 'ratings' => [], 'days' => [], 'history' => [], 'votes' => [],
        'feed' => ['at' => 0, 'items' => [], 'fails' => 0],
        'discover' => ['at' => 0, 'items' => [], 'queries' => [], 'avoid' => [], 'via' => ''],
        'persona' => ['text' => '', 'at' => 0],
        'update' => ['checkedAt' => 0, 'latest' => null, 'log' => []],
    ];
}

function ensure_dir(): void {
    if (!is_dir(DATA_DIR)) mkdir(DATA_DIR, 0750, true);
    if (!is_file(DATA_DIR . '/.htaccess')) {
        file_put_contents(DATA_DIR . '/.htaccess', "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
        file_put_contents(DATA_DIR . '/index.html', '');
    }
}

function load_state(): array {
    $d = defaults();
    if (!is_file(STATE_FILE)) return $d;
    $raw = (string)file_get_contents(STATE_FILE);
    $json = substr($raw, strpos($raw, "\n") + 1);
    $s = json_decode($json, true);
    if (!is_array($s)) return $d;
    $s += $d;
    foreach (['auth', 'secrets', 'settings', 'feed', 'discover', 'persona', 'update'] as $k) $s[$k] = (is_array($s[$k]) ? $s[$k] : []) + $d[$k];
    apply_timezone($s);
    return $s;
}

function save_state(array $s): void {
    ensure_dir();
    $tmp = STATE_FILE . '.' . bin2hex(random_bytes(4));
    file_put_contents($tmp, GUARD . json_encode($s, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    rename($tmp, STATE_FILE);
}

/** Read-modify-write under an exclusive lock. $fn receives the state by reference. */
function mutate(callable $fn): mixed {
    ensure_dir();
    $fh = fopen(DATA_DIR . '/.lock', 'c');
    flock($fh, LOCK_EX);
    try {
        $s = load_state();
        $r = $fn($s);
        save_state($s);
        return $r;
    } finally {
        flock($fh, LOCK_UN);
        fclose($fh);
    }
}

/* ---------------- auth ---------------- */

function is_https(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

function base_url(): string {
    $dir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');
    return (is_https() ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . $dir . '/';
}

function authed(array $s): bool {
    $t = (string)($_COOKIE['dl_auth'] ?? '');
    if ($t === '' || $s['auth']['hash'] === '') return false;
    $h = hash('sha256', $t);
    foreach ($s['auth']['tokens'] as $x) if (hash_equals((string)$x, $h)) return true;
    return false;
}

function issue_token(array &$s): void {
    $t = bin2hex(random_bytes(24));
    $s['auth']['tokens'][] = hash('sha256', $t);
    $s['auth']['tokens'] = array_values(array_slice($s['auth']['tokens'], -10));
    setcookie('dl_auth', $t, ['expires' => time() + 31536000, 'path' => '/', 'secure' => is_https(), 'httponly' => true, 'samesite' => 'Lax']);
}

/* ---------------- helpers ---------------- */

function str_clean(mixed $v, int $max = 300): string {
    return mb_substr(trim((string)$v), 0, $max);
}

function iso_dur(string $p): int {
    preg_match('/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/', $p, $m);
    return (int)($m[1] ?? 0) * 86400 + (int)($m[2] ?? 0) * 3600 + (int)($m[3] ?? 0) * 60 + (int)($m[4] ?? 0);
}

function parse_video(string $u): ?array {
    $u = trim($u);
    if (preg_match('/^[\w-]{11}$/', $u)) return ['vid' => $u, 'short' => false];
    if (preg_match('~(?:v=|youtu\.be/|/embed/|/shorts/|/live/)([\w-]{11})~', $u, $m)) return ['vid' => $m[1], 'short' => str_contains($u, '/shorts/')];
    return null;
}

/* ---------------- HTTP ---------------- */

/** Parallel GET requests. Returns [key => ['code'=>int, 'json'=>array|null]]. */
function http_get_multi(array $urls, int $timeout = 20): array {
    $out = [];
    foreach (array_chunk($urls, 10, true) as $chunk) {
        $mh = curl_multi_init();
        $hs = [];
        foreach ($chunk as $k => $u) {
            $h = curl_init($u);
            curl_setopt_array($h, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 8]);
            curl_multi_add_handle($mh, $h);
            $hs[$k] = $h;
        }
        do {
            $st = curl_multi_exec($mh, $running);
            if ($running) curl_multi_select($mh, 1.0);
        } while ($running && $st === CURLM_OK);
        foreach ($hs as $k => $h) {
            $out[$k] = ['code' => (int)curl_getinfo($h, CURLINFO_HTTP_CODE), 'json' => json_decode((string)curl_multi_getcontent($h), true)];
            curl_multi_remove_handle($mh, $h);
        }
        curl_multi_close($mh);
    }
    return $out;
}

function yt_url(string $path, array $p, string $key): string {
    return 'https://www.googleapis.com/youtube/v3/' . $path . '?' . http_build_query($p + ['key' => $key]);
}

function yt_one(string $path, array $p, string $key): array {
    $r = http_get_multi([yt_url($path, $p, $key)])[0];
    if ($r['code'] !== 200) {
        $reason = $r['json']['error']['errors'][0]['reason'] ?? '';
        if ($reason === 'subscriptionForbidden') throw new RuntimeException('Your subscriptions are private. Make them public (YouTube → Settings → Privacy) or use the CSV import.');
        throw new RuntimeException('YouTube: ' . strip_tags((string)($r['json']['error']['message'] ?? ('HTTP ' . $r['code']))));
    }
    return $r['json'] ?? [];
}

function need_yt(array $s): string {
    if ($s['secrets']['yt'] === '') throw new RuntimeException('Add your YouTube API key in Settings first.');
    return $s['secrets']['yt'];
}

/** Metadata for up to many video ids, keyed by id. */
function video_meta(array $ids, string $key): array {
    $urls = [];
    foreach (array_chunk(array_values(array_unique($ids)), 50) as $i => $c) $urls[$i] = yt_url('videos', ['part' => 'snippet,contentDetails', 'id' => implode(',', $c)], $key);
    $out = [];
    foreach (http_get_multi($urls) as $r) {
        foreach ($r['json']['items'] ?? [] as $it) {
            $out[$it['id']] = [
                'vid' => $it['id'], 'title' => $it['snippet']['title'], 'channel' => $it['snippet']['channelTitle'],
                'channelId' => $it['snippet']['channelId'], 'published' => $it['snippet']['publishedAt'],
                'dur' => iso_dur($it['contentDetails']['duration'] ?? ''), 'live' => $it['snippet']['liveBroadcastContent'] ?? 'none',
            ];
        }
    }
    return $out;
}

function ok_video(array $v, array $s): bool {
    return $v['live'] === 'none' && $v['dur'] >= $s['settings']['minDur'] * 60 && stripos($v['title'], '#shorts') === false;
}

/* ---------------- channels ---------------- */

function resolve_channel(string $q, string $key): ?array {
    $q = trim($q);
    if ($q === '') return null;
    if (preg_match('/(UC[\w-]{22})/', $q, $m)) $p = ['part' => 'snippet', 'id' => $m[1]];
    elseif (preg_match('/@([\w.\-]+)/', $q, $m)) $p = ['part' => 'snippet', 'forHandle' => '@' . $m[1]];
    else $p = ['part' => 'snippet', 'forHandle' => '@' . ltrim($q, '@')];
    $c = yt_one('channels', $p, $key)['items'][0] ?? null;
    return $c ? ['id' => $c['id'], 'title' => $c['snippet']['title']] : null;
}

/** Newest long-form video ids per channel. Tries the "long videos only" playlist, falls back to all uploads. */
function channel_uploads(array $channelIds, string $key, int $n = 6): array {
    $ids = []; $fails = 0; $retry = [];
    $urls = [];
    foreach ($channelIds as $cid) $urls[$cid] = yt_url('playlistItems', ['part' => 'contentDetails', 'playlistId' => 'UULF' . substr($cid, 2), 'maxResults' => $n], $key);
    foreach (http_get_multi($urls) as $cid => $r) {
        if ($r['code'] === 200) { foreach ($r['json']['items'] ?? [] as $it) $ids[$it['contentDetails']['videoId']] = $cid; }
        else $retry[$cid] = yt_url('playlistItems', ['part' => 'contentDetails', 'playlistId' => 'UU' . substr($cid, 2), 'maxResults' => $n + 4], $key);
    }
    foreach (http_get_multi($retry) as $cid => $r) {
        if ($r['code'] === 200) { foreach ($r['json']['items'] ?? [] as $it) $ids[$it['contentDetails']['videoId']] = $cid; }
        else $fails++;
    }
    return [$ids, $fails];
}

function refresh_feed(array $s): array {
    $key = need_yt($s);
    [$ids, $fails] = channel_uploads(array_column($s['channels'], 'id'), $key);
    $cut = time() - $s['settings']['maxAge'] * 86400;
    $items = array_values(array_filter(video_meta(array_keys($ids), $key), fn($v) => ok_video($v, $s) && strtotime($v['published']) >= $cut));
    usort($items, fn($a, $b) => strcmp($b['published'], $a['published']));
    return ['at' => time(), 'items' => array_slice($items, 0, 150), 'fails' => $fails];
}

function check_subs(array $s): array {
    $key = need_yt($s);
    if ($s['settings']['myChannel'] === '') throw new RuntimeException('Enter your own channel (@handle) in Settings first.');
    $me = resolve_channel($s['settings']['myChannel'], $key);
    if (!$me) throw new RuntimeException('Could not find your channel.');
    $known = array_flip(array_column($s['channels'], 'id'));
    $out = []; $tok = ''; $n = 0;
    do {
        $p = ['part' => 'snippet', 'channelId' => $me['id'], 'maxResults' => 50, 'order' => 'alphabetical'];
        if ($tok) $p['pageToken'] = $tok;
        $r = yt_one('subscriptions', $p, $key);
        foreach ($r['items'] ?? [] as $it) {
            $id = $it['snippet']['resourceId']['channelId'] ?? '';
            if ($id && !isset($known[$id]) && empty($s['ignoredSubs'][$id])) $out[] = ['id' => $id, 'title' => $it['snippet']['title']];
        }
        $tok = $r['nextPageToken'] ?? '';
    } while ($tok && ++$n < 20);
    return $out;
}

/* ---------------- taste profile + Claude ---------------- */

function query_scores(array $s): array {
    $sc = [];
    foreach ($s['votes'] as $v) if (!empty($v['q'])) { $sc[$v['q']] ??= [0, 0]; $sc[$v['q']][$v['v'] > 0 ? 0 : 1]++; }
    return $sc;
}

function build_prompt(array $s): string {
    $L = [];
    $L[] = "You help one person use YouTube deliberately. They follow a small, hand-picked list of channels, avoid Shorts and algorithmic feeds, and want a few well-chosen suggestions each week that help them discover channels they don't follow yet. You keep a short taste profile of them that evolves with their viewing and feedback.";
    $L[] = 'Today: ' . date('l, j F Y');
    $L[] = "\n## In their own words";
    $L[] = $s['settings']['interests'] !== '' ? $s['settings']['interests'] : '(nothing written yet)';
    $L[] = "\n## Current taste profile (your last version, possibly edited by them)";
    $L[] = $s['persona']['text'] !== '' ? $s['persona']['text'] : '(none yet — create the first one)';
    $L[] = "\n## Channels they follow (" . count($s['channels']) . ')';
    $L[] = implode(', ', array_slice(array_map(fn($c) => $c['title'] . (!empty($c['trial']) ? ' (trying out)' : ''), $s['channels']), 0, 200)) ?: '(none)';

    $L[] = "\n## Recently watched (newest first; minutes actually watched, their stated reason, their rating)";
    $hist = array_slice($s['history'], 0, 40);
    if (!$hist) $L[] = '(nothing yet)';
    foreach ($hist as $h) {
        $v = $s['votes'][$h['vid']]['v'] ?? 0;
        $L[] = '- ' . $h['title'] . ' — ' . $h['channel'] . ' · ' . max(1, (int)round($h['secs'] / 60)) . ' min'
            . (!empty($h['intent']) ? ' · reason: ' . $h['intent'] : '') . ($v > 0 ? ' · rated: worth it' : ($v < 0 ? ' · rated: not worth it' : ''));
    }

    $votes = $s['votes'];
    uasort($votes, fn($a, $b) => ($b['at'] ?? 0) <=> ($a['at'] ?? 0));
    $L[] = "\n## Ratings on suggestions and other videos (newest first)";
    $n = 0;
    foreach ($votes as $v) {
        if ($n++ >= 60) break;
        $L[] = '- ' . ($v['v'] > 0 ? 'LIKED' : 'DISLIKED') . ': ' . ($v['t'] ?? '') . ' — ' . ($v['c'] ?? '') . (!empty($v['q']) ? ' (found via search "' . $v['q'] . '")' : '');
    }
    if ($n === 0) $L[] = '(no ratings yet)';

    $dis = $s['dismissed'];
    uasort($dis, fn($a, $b) => ($b['at'] ?? 0) <=> ($a['at'] ?? 0));
    $dis = array_filter(array_slice($dis, 0, 30), fn($d) => !empty($d['t']));
    $L[] = "\n## Marked \"not interested\"";
    $L[] = $dis ? implode("\n", array_map(fn($d) => '- ' . $d['t'] . ' — ' . ($d['c'] ?? ''), $dis)) : '(none)';

    $sc = query_scores($s);
    $L[] = "\n## Your previous search queries (likes / dislikes of what they found)";
    $qs = $s['discover']['queries'];
    if (!$qs) $L[] = '(none yet)';
    foreach ($qs as $q) { $x = $sc[$q['q']] ?? [0, 0]; $L[] = '- "' . $q['q'] . '" (' . ($q['kind'] ?? '') . "): {$x[0]} liked / {$x[1]} disliked"; }
    if ($s['discover']['avoid']) $L[] = 'Previously noted to avoid: ' . implode(', ', $s['discover']['avoid']);

    $L[] = <<<TXT

## Your task
1. Update the taste profile: 120–220 words as short bullet points covering core interests, adjacent curiosities, formats and lengths they enjoy, languages, and what to avoid. Ground every point in the data above. Keep what still holds, revise what the ratings contradict. Their own words take priority over your inferences.
2. Write 8 YouTube search queries that find longer videos (not Shorts) from channels they don't follow yet: 5 close to their core interests, 2 adjacent, 1 deliberate wildcard that could widen their horizon. Make each query specific (3–6 words), the way a person would type it into YouTube search, in whichever language finds the best content (matching the languages they watch in). Don't reuse queries whose results were disliked.
3. List a few topics or kinds of content to avoid.

Reply with JSON only, no other text, in exactly this shape:
{"persona": "…", "queries": [{"q": "…", "why": "one short sentence addressed to them", "kind": "core|adjacent|wildcard"}], "avoid": ["…"]}
TXT;
    return implode("\n", $L);
}

function parse_plan(string $text): array {
    $a = strpos($text, '{'); $b = strrpos($text, '}');
    $j = ($a !== false && $b !== false) ? json_decode(substr($text, $a, $b - $a + 1), true) : null;
    if (!is_array($j) || empty($j['queries']) || !is_array($j['queries'])) throw new RuntimeException('Could not read the reply. Paste the whole JSON answer from Claude.');
    $qs = [];
    foreach (array_slice($j['queries'], 0, 12) as $q) {
        $t = str_clean(is_array($q) ? ($q['q'] ?? '') : $q, 120);
        if ($t !== '') $qs[] = ['q' => $t, 'why' => str_clean(is_array($q) ? ($q['why'] ?? '') : '', 300), 'kind' => str_clean(is_array($q) ? ($q['kind'] ?? '') : '', 20)];
    }
    if (!$qs) throw new RuntimeException('The reply contained no search queries.');
    return ['persona' => str_clean($j['persona'] ?? '', 4000), 'queries' => $qs, 'avoid' => array_map(fn($x) => str_clean($x, 120), array_slice((array)($j['avoid'] ?? []), 0, 12))];
}

function call_claude(array $s, string $prompt): string {
    $key = $s['secrets']['claude'];
    if ($key === '') throw new RuntimeException('No Claude API key saved.');
    $h = curl_init('https://api.anthropic.com/v1/messages');
    curl_setopt_array($h, [
        CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 150, CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_HTTPHEADER => ['content-type: application/json', 'x-api-key: ' . $key, 'anthropic-version: 2023-06-01'],
        CURLOPT_POSTFIELDS => json_encode(['model' => $s['settings']['model'] ?: 'claude-sonnet-5-5', 'max_tokens' => 2500, 'messages' => [['role' => 'user', 'content' => $prompt]]]),
    ]);
    $body = curl_exec($h);
    $code = (int)curl_getinfo($h, CURLINFO_HTTP_CODE);
    $j = json_decode((string)$body, true);
    if ($code !== 200) throw new RuntimeException('Claude API: ' . ($j['error']['message'] ?? ($body === false ? 'no connection' : "HTTP $code")));
    $text = '';
    foreach ($j['content'] ?? [] as $c) if (($c['type'] ?? '') === 'text') $text .= $c['text'];
    return $text;
}

/** Channels that several of your channels feature on their channel page. */
function featured_channels(array $s, array $known, string $key): array {
    $pool = array_column($s['channels'], 'title', 'id');
    $ids = array_keys($pool);
    shuffle($ids);
    $urls = [];
    foreach (array_slice($ids, 0, 25) as $cid) $urls[$cid] = yt_url('channelSections', ['part' => 'snippet,contentDetails', 'channelId' => $cid], $key);
    $by = [];
    foreach (http_get_multi($urls) as $cid => $r) {
        foreach ($r['json']['items'] ?? [] as $sec) {
            if (($sec['snippet']['type'] ?? '') !== 'multipleChannels') continue;
            foreach ($sec['contentDetails']['channels'] ?? [] as $f) if (!isset($known[$f]) && empty($s['ignoredSubs'][$f])) $by[$f][$pool[$cid]] = 1;
        }
    }
    uasort($by, fn($a, $b) => count($b) <=> count($a));
    return array_map('array_keys', array_slice($by, 0, 4, true));
}

function build_discover(array $s, array $plan): array {
    $key = need_yt($s);
    $known = array_flip(array_column($s['channels'], 'id'));
    $skip = $s['watched'] + $s['dismissed'];
    foreach ($s['votes'] as $vid => $v) if ($v['v'] < 0) $skip[$vid] = 1;

    $urls = [];
    foreach ($plan['queries'] as $i => $q) $urls[$i] = yt_url('search', ['part' => 'snippet', 'type' => 'video', 'q' => $q['q'], 'maxResults' => 10, 'videoEmbeddable' => 'true'], $key);
    $byQuery = [];
    foreach (http_get_multi($urls) as $i => $r) {
        foreach ($r['json']['items'] ?? [] as $it) {
            $vid = $it['id']['videoId'] ?? null;
            if ($vid && !isset($skip[$vid]) && !isset($known[$it['snippet']['channelId'] ?? ''])) $byQuery[$i][] = $vid;
        }
    }
    $feat = featured_channels($s, $known, $key);
    [$featVids] = $feat ? channel_uploads(array_keys($feat), $key, 3) : [[], 0];

    $all = array_merge(...array_values($byQuery ?: [[]]));
    $meta = video_meta(array_merge($all, array_keys($featVids)), $key);

    $picked = []; $usedCh = [];
    $lists = [];
    foreach ($byQuery as $i => $vids) {
        $lists[$i] = [];
        foreach ($vids as $vid) {
            $v = $meta[$vid] ?? null;
            if (!$v || !ok_video($v, $s) || isset($usedCh[$v['channelId']]) || count($lists[$i]) >= 2) continue;
            $usedCh[$v['channelId']] = 1;
            $lists[$i][] = $v + ['why' => $plan['queries'][$i]['why'], 'q' => $plan['queries'][$i]['q'], 'kind' => $plan['queries'][$i]['kind'], 'src' => 'search'];
        }
    }
    $featItems = [];
    foreach ($feat as $cid => $fans) {
        $cands = array_filter(array_map(fn($vid) => $meta[$vid] ?? null, array_keys($featVids, $cid, true)), fn($v) => $v && ok_video($v, $s) && !isset($skip[$v['vid']]));
        usort($cands, fn($a, $b) => strcmp($b['published'], $a['published']));
        if ($cands && !isset($usedCh[$cid])) {
            $usedCh[$cid] = 1;
            $featItems[] = $cands[0] + ['why' => 'Featured by ' . implode(', ', array_slice($fans, 0, 3)) . (count($fans) > 3 ? ' and ' . (count($fans) - 3) . ' more' : '') . ' — channels you follow.', 'q' => '', 'kind' => 'featured', 'src' => 'featured'];
        }
    }
    // Interleave: one per query per round, featured channels mixed in.
    for ($round = 0; $round < 2; $round++) {
        foreach ($lists as $l) if (isset($l[$round])) $picked[] = $l[$round];
        if ($round === 0) array_push($picked, ...array_slice($featItems, 0, 2));
    }
    array_push($picked, ...array_slice($featItems, 2));
    return array_slice($picked, 0, (int)$s['settings']['discoverSize']);
}

function apply_plan(array &$s, array $plan, array $items, string $via): void {
    if ($plan['persona'] !== '') $s['persona'] = ['text' => $plan['persona'], 'at' => time()];
    $s['discover'] = ['at' => time(), 'items' => $items, 'queries' => $plan['queries'], 'avoid' => $plan['avoid'], 'via' => $via];
}

/** One entry per video in the ratings history (newest first), so every rating can be undone. */
function rate_log(array &$s, string $vid, string $kind, string $t, string $c, string $src): void {
    $s['ratings'] = array_values(array_filter($s['ratings'], fn($r) => $r['vid'] !== $vid));
    array_unshift($s['ratings'], ['vid' => $vid, 'kind' => $kind, 't' => $t, 'c' => $c, 'src' => str_clean($src, 20), 'at' => time()]);
    $s['ratings'] = array_slice($s['ratings'], 0, 200);
}

/* ---------------- client view ---------------- */

function client_state(array $s): array {
    $c = $s;
    unset($c['auth'], $c['secrets']);
    $hint = fn($k) => $k === '' ? '' : '…' . substr($k, -4);
    $c['has'] = ['yt' => $s['secrets']['yt'] !== '', 'claude' => $s['secrets']['claude'] !== '', 'gh' => $s['secrets']['gh'] !== '',
                 'ytHint' => $hint($s['secrets']['yt']), 'claudeHint' => $hint($s['secrets']['claude']), 'ghHint' => $hint($s['secrets']['gh'])];
    $c['backups'] = list_backups();
    $c['defaultRepo'] = DEFAULT_REPO;
    $c['cronUrl'] = base_url() . 'cron.php?key=' . $s['auth']['cron'];
    $c['version'] = VERSION;
    return $c;
}

function export_state(array $s): array {
    $c = $s;
    unset($c['auth'], $c['secrets']);
    return $c;
}

/* ---------------- updates ---------------- */
// Program files are replaced from a GitHub release. data/ is never touched.
// Before every install or restore, the current program files are zipped into data/backups/.

const UPDATE_SKIP = ['data', '.github', '.git', '.gitignore', 'README.md', 'LICENSE', 'LICENSE.md', 'LICENSE.txt'];

function update_repo(array $s): string {
    $r = trim((string)($s['settings']['updateRepo'] ?: DEFAULT_REPO));
    $r = trim((string)preg_replace('~^(https?://)?(www\.)?github\.com/~i', '', $r), '/');
    $r = (string)preg_replace('~\.git$~', '', $r);
    if (!preg_match('~^[\w.-]+/[\w.-]+$~', $r)) throw new RuntimeException('Enter your GitHub repository under Settings → Updates, e.g. yourname/slowww.');
    return $r;
}

function gh_request(string $url, array $s, ?string $saveTo = null): array {
    $hdr = ['User-Agent: slowww-updater', 'Accept: application/vnd.github+json', 'X-GitHub-Api-Version: 2022-11-28'];
    if ($s['secrets']['gh'] !== '') $hdr[] = 'Authorization: Bearer ' . $s['secrets']['gh'];
    $h = curl_init($url);
    $o = [CURLOPT_HTTPHEADER => $hdr, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 5, CURLOPT_TIMEOUT => 120, CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_MAXFILESIZE => 30 * 1024 * 1024];
    $fh = null;
    if ($saveTo !== null) { $fh = fopen($saveTo, 'wb'); $o[CURLOPT_FILE] = $fh; } else $o[CURLOPT_RETURNTRANSFER] = true;
    curl_setopt_array($h, $o);
    $body = curl_exec($h);
    $code = (int)curl_getinfo($h, CURLINFO_HTTP_CODE);
    if ($fh) fclose($fh);
    if ($body === false && $code === 0) throw new RuntimeException('Could not reach GitHub.');
    return ['code' => $code, 'body' => is_string($body) ? $body : ''];
}

function check_update(array $s): array {
    $repo = update_repo($s);
    $r = gh_request("https://api.github.com/repos/$repo/releases/latest", $s);
    if ($r['code'] === 404) throw new RuntimeException("No published release found in $repo. Check the name, that the repository is public (or add a GitHub token), and that a release exists that isn't marked as pre-release.");
    $j = json_decode($r['body'], true);
    if ($r['code'] === 429 || ($r['code'] === 403 && stripos((string)($j['message'] ?? ''), 'rate limit') !== false)) throw new RuntimeException('GitHub limits requests without a token. Try again in an hour, or add a GitHub token.');
    if ($r['code'] === 401) throw new RuntimeException('GitHub rejected the token. Check or remove it under Updates.');
    if ($r['code'] !== 200 || !is_array($j) || empty($j['tag_name'])) throw new RuntimeException('GitHub answered with HTTP ' . $r['code'] . (!empty($j['message']) ? ': ' . str_clean($j['message'], 200) : '.'));
    $ver = ltrim((string)$j['tag_name'], 'vV');
    return [
        'repo' => $repo, 'tag' => (string)$j['tag_name'], 'version' => $ver, 'name' => str_clean($j['name'] ?? '', 200),
        'notes' => str_clean($j['body'] ?? '', 6000), 'published' => (string)($j['published_at'] ?? ''), 'url' => (string)($j['html_url'] ?? ''),
        'newer' => version_compare($ver, VERSION, '>'), 'checkedAt' => time(),
    ];
}

/** Relative paths of all program files below $dir (skips data/, dotfiles, docs). */
function app_files(string $dir): array {
    $out = [];
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS));
    foreach ($it as $f) {
        if (!$f->isFile()) continue;
        $rel = str_replace('\\', '/', substr($f->getPathname(), strlen($dir) + 1));
        $top = explode('/', $rel)[0];
        if (in_array($top, UPDATE_SKIP, true) || str_starts_with($top, '.') || str_ends_with(strtolower($rel), '.md')) continue;
        $out[] = $rel;
    }
    sort($out);
    return $out;
}

function rrmdir(string $d): void {
    if (!is_dir($d)) return;
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($d, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($it as $f) $f->isDir() ? rmdir($f->getPathname()) : unlink($f->getPathname());
    rmdir($d);
}

function safe_extract(string $zipFile, string $to): void {
    $zip = new ZipArchive();
    if ($zip->open($zipFile) !== true) throw new RuntimeException('The download is not a valid zip file.');
    for ($i = 0; $i < $zip->numFiles; $i++) {
        $n = (string)$zip->getNameIndex($i);
        if (str_contains($n, '..') || str_starts_with($n, '/') || str_contains($n, '\\') || str_contains($n, ':')) { $zip->close(); throw new RuntimeException('Unsafe path in zip: ' . $n); }
    }
    $zip->extractTo($to);
    $zip->close();
}

/** The folder inside an extracted release that holds lib.php (GitHub wraps everything in "owner-repo-sha/"). */
function release_root(string $dir): string {
    if (is_file("$dir/lib.php")) return $dir;
    foreach (glob("$dir/*", GLOB_ONLYDIR) ?: [] as $d) if (is_file("$d/lib.php")) return $d;
    throw new RuntimeException('lib.php not found in the release. Is index.php at the top level of the repository?');
}

function file_version(string $lib): string {
    return preg_match("/const VERSION = '([^']+)'/", (string)@file_get_contents($lib), $m) ? $m[1] : '';
}

/** Copy files from $root into the app folder: assets first, PHP after, lib.php last; each file written atomically. */
function copy_into_app(string $root, array $files): void {
    usort($files, fn($a, $b) => [str_ends_with($a, '.php'), $a === 'lib.php', $a] <=> [str_ends_with($b, '.php'), $b === 'lib.php', $b]);
    foreach ($files as $f) {
        $dst = __DIR__ . '/' . $f;
        if (!is_dir(dirname($dst)) && !mkdir(dirname($dst), 0755, true)) throw new RuntimeException("Could not create folder for $f.");
        $tmp = $dst . '.new-' . bin2hex(random_bytes(3));
        if (!copy("$root/$f", $tmp) || !rename($tmp, $dst)) { @unlink($tmp); throw new RuntimeException("Could not write $f."); }
        if (str_ends_with($f, '.php') && function_exists('opcache_invalidate')) @opcache_invalidate($dst, true);
    }
}

function check_writable(array $files): void {
    foreach ($files as $f) {
        $t = __DIR__ . '/' . $f;
        $d = dirname($t);
        while (!is_dir($d)) $d = dirname($d);
        if ((is_file($t) && !is_writable($t)) || !is_writable($d)) throw new RuntimeException("PHP isn't allowed to change $f. Make the app folder and its files writable (e.g. 755/644 owned by the web user), or update by hand.");
    }
}

function list_backups(): array {
    $out = [];
    foreach (glob(DATA_DIR . '/backups/*.zip') ?: [] as $f) {
        preg_match('/^v([\w.\-]+?)_(\d{8}-\d{6})(?:-\d+)?\.zip$/', basename($f), $m);
        $out[] = ['name' => basename($f), 'version' => $m[1] ?? '?', 'at' => filemtime($f) ?: 0];
    }
    usort($out, fn($a, $b) => $b['at'] <=> $a['at']);
    return $out;
}

function make_backup(): string {
    ensure_dir();
    if (!is_dir(DATA_DIR . '/backups')) mkdir(DATA_DIR . '/backups', 0750, true);
    $ver = file_version(__DIR__ . '/lib.php') ?: VERSION;   // the files on disk, not the code in memory
    $base = DATA_DIR . '/backups/v' . $ver . '_' . date('Ymd-His');
    $path = $base . '.zip';
    for ($i = 2; is_file($path); $i++) $path = $base . '-' . $i . '.zip';
    $zip = new ZipArchive();
    if ($zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) throw new RuntimeException('Could not create a backup in data/backups.');
    foreach (app_files(__DIR__) as $f) $zip->addFile(__DIR__ . '/' . $f, $f);
    $zip->close();
    foreach (array_slice(list_backups(), 5) as $old) @unlink(DATA_DIR . '/backups/' . $old['name']); // keep the newest 5
    return basename($path);
}

/** Validate an extracted release or backup and install it. Returns the installed version. */
function install_tree(string $root, ?string $expect): string {
    foreach (['index.php', 'api.php', 'lib.php', 'cron.php', 'assets/app.js', 'assets/app.css'] as $f)
        if (!is_file("$root/$f")) throw new RuntimeException("The package is missing $f.");
    $ver = file_version("$root/lib.php");
    if ($ver === '') throw new RuntimeException('No version number found in lib.php of the package.');
    if ($expect !== null && $ver !== $expect) throw new RuntimeException("The release is tagged v$expect but its lib.php says $ver. Set VERSION in lib.php to $expect before publishing the release.");
    $files = app_files($root);
    check_writable($files);
    make_backup();
    copy_into_app($root, $files);
    if (function_exists('opcache_reset')) @opcache_reset();
    return $ver;
}

function require_zip(): void {
    if (!class_exists('ZipArchive')) throw new RuntimeException('Your server lacks PHP\'s zip extension. Enable it in your hosting panel, or update by hand.');
}

function install_update(array $s): array {
    require_zip();
    $info = check_update($s);
    ensure_dir();
    $tmp = DATA_DIR . '/tmp-' . bin2hex(random_bytes(4));
    mkdir($tmp, 0750, true);
    try {
        $zipFile = "$tmp/release.zip";
        $r = gh_request('https://api.github.com/repos/' . $info['repo'] . '/zipball/' . rawurlencode($info['tag']), $s, $zipFile);
        if ($r['code'] !== 200 || filesize($zipFile) < 500) throw new RuntimeException('Download from GitHub failed (HTTP ' . $r['code'] . ').');
        safe_extract($zipFile, "$tmp/x");
        $ver = install_tree(release_root("$tmp/x"), $info['version']);
        return ['from' => VERSION, 'to' => $ver];
    } finally {
        rrmdir($tmp);
    }
}

function restore_backup(string $name): array {
    require_zip();
    $names = array_column(list_backups(), 'name');
    if (!in_array($name, $names, true)) throw new RuntimeException('Backup not found.');
    $tmp = DATA_DIR . '/tmp-' . bin2hex(random_bytes(4));
    mkdir($tmp, 0750, true);
    try {
        safe_extract(DATA_DIR . '/backups/' . $name, $tmp);
        $ver = install_tree($tmp, null);
        return ['from' => VERSION, 'to' => $ver];
    } finally {
        rrmdir($tmp);
    }
}
