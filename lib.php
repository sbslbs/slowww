<?php
declare(strict_types=1);
if (!defined('DL')) { http_response_code(404); exit; }
// A private app: ask search engines and AI crawlers to stay out (robots.txt says the same)
if (PHP_SAPI !== 'cli' && !headers_sent()) header('X-Robots-Tag: noindex, nofollow, noarchive, nosnippet, noimageindex, noai, noimageai');

const VERSION = '0.18.1';
const DEFAULT_REPO = '';   // e.g. 'yourname/slowww' — used when Settings → Updates is empty
const DATA_DIR = __DIR__ . '/data';
const STATE_FILE = DATA_DIR . '/state.php';
const ARCHIVE_FILE = DATA_DIR . '/history-archive.php'; // watch history older than the newest 400 entries, never deleted
const INFO_FILE = DATA_DIR . '/info.php';               // YouTube category, tags and description start for videos and channels that matter
const GUARD = "<?php http_response_code(404); exit; ?>\n";

/* ---------------- storage ---------------- */

/** Uses the timezone chosen in Settings; otherwise the server's default. */
function apply_timezone(array $s): void {
    $tz = (string)($s['settings']['timezone'] ?? '');
    if ($tz !== '' && in_array($tz, timezone_identifiers_list(), true)) date_default_timezone_set($tz);
}

function defaults(): array {
    return [
        'auth' => ['hash' => '', 'tokens' => [], 'cron' => bin2hex(random_bytes(16)), 'fails' => 0, 'lockUntil' => 0],
        'secrets' => ['yt' => '', 'claude' => '', 'gh' => ''],
        'settings' => [
            'budget' => 60, 'dayStart' => 0, 'hardStop' => false, 'minDur' => 4, 'maxAge' => 21, 'feedSize' => 15,
            'discoverSize' => 12, 'model' => 'claude-sonnet-5-5', 'myChannel' => '', 'interests' => '', 'timezone' => '', 'updateRepo' => '', 'palette' => 'ultramarine', 'appearance' => 'auto', 'autoUpdate' => false,
        ],
        'channels' => [], 'ignoredSubs' => [], 'watchlist' => [],
        'watched' => [], 'dismissed' => [], 'pos' => [], 'started' => [], 'ratings' => [], 'days' => [], 'history' => [], 'votes' => [], 'chanSeen' => [],
        'feed' => ['at' => 0, 'items' => [], 'fails' => 0],
        'discover' => ['at' => 0, 'items' => [], 'queries' => [], 'avoid' => [], 'via' => ''],
        // words on the "why are you watching" field, one list per corner; Claude freshens them each round
        'intentWords' => INTENT_WORDS,
        'persona' => ['text' => '', 'at' => 0],
        'update' => ['checkedAt' => 0, 'latest' => null, 'log' => [], 'cleaned' => ''],
        'taste' => ['themes' => [], 'genres' => [], 'videos' => [], 'refs' => [], 'resortRefs' => [], 'round' => 0, 'roundAt' => 0, 'log' => [], 'wish' => ''],
    ];
}

function ensure_dir(): void {
    if (!is_dir(DATA_DIR)) mkdir(DATA_DIR, 0750, true);
    if (!is_file(DATA_DIR . '/.htaccess')) {
        file_put_contents(DATA_DIR . '/.htaccess', "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
        file_put_contents(DATA_DIR . '/index.html', '');
    }
}

/* The watch prompt is a field: x from relaxed (-1) to focused (+1), y from feeling (-1) to mind (+1).
 * Taps are saved as coordinates, so they can be read again with other words later. */
const INTENT_WORDS = ['relaxed_mind' => ['catch up', 'stay curious', 'browse ideas'], 'focused_mind' => ['learn something', 'go deep', 'solve a problem'],
                      'relaxed_feeling' => ['unwind', 'comfort', 'company'], 'focused_feeling' => ['be inspired', 'laugh', 'be moved']];
const OLD_INTENTS = ['To learn' => [0.6, 0.6], 'To relax, on purpose' => [-0.6, -0.2], 'Creator I follow' => [-0.5, -0.7], 'Curious about a pick' => [-0.3, 0.5]];

function load_state(): array {
    $d = defaults();
    if (!is_file(STATE_FILE)) return $d;
    $raw = (string)file_get_contents(STATE_FILE);
    $json = substr($raw, strpos($raw, "\n") + 1);
    $s = json_decode($json, true);
    if (!is_array($s)) return $d;
    $s += $d;
    foreach (['auth', 'secrets', 'settings', 'feed', 'discover', 'persona', 'update', 'taste'] as $k) $s[$k] = (is_array($s[$k]) ? $s[$k] : []) + $d[$k];
    if (!is_array($s['intentWords']) || array_diff_key(INTENT_WORDS, $s['intentWords'])) $s['intentWords'] = INTENT_WORDS;
    $i = 0; foreach ($s['taste']['themes'] as &$t) { if (!isset($t['ci'])) $t['ci'] = OLD_THEME_COLORS[strtoupper((string)($t['color'] ?? ''))] ?? $i % count(THEME_COLORS); $i++; } // themes keep a position, not a color
    unset($t);
    foreach ($s['history'] as &$h) if (!isset($h['ix']) && isset(OLD_INTENTS[$h['intent'] ?? ''])) [$h['ix'], $h['iy']] = OLD_INTENTS[$h['intent']]; // older chip answers
    unset($h);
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

/** The spoken language of a video as a short code ('en', 'de', 'ja'…), or '' when unknown: what YouTube says about the audio,
 *  then the video's own language, then the script of the title (Japanese, Korean, Russian… give themselves away). */
function video_lang(array $sn): string {
    foreach (['defaultAudioLanguage', 'defaultLanguage'] as $k) {
        $l = strtolower(explode('-', (string)($sn[$k] ?? ''))[0]);
        if (preg_match('/^[a-z]{2,3}$/', $l) && !in_array($l, ['zxx', 'und', 'mul'], true)) return $l;
    }
    return title_lang((string)($sn['title'] ?? ''));
}
function title_lang(string $t): string {
    foreach (['ja' => '/[\x{3040}-\x{30ff}]/u', 'ko' => '/[\x{ac00}-\x{d7af}]/u', 'ru' => '/[\x{0400}-\x{04ff}]/u', 'ar' => '/[\x{0600}-\x{06ff}]/u', 'th' => '/[\x{0e00}-\x{0e7f}]/u',
              'el' => '/[\x{0370}-\x{03ff}]/u', 'he' => '/[\x{0590}-\x{05ff}]/u', 'hi' => '/[\x{0900}-\x{097f}]/u', 'zh' => '/[\x{4e00}-\x{9fff}]/u'] as $l => $re) if (preg_match($re, $t)) return $l;
    return '';
}

/** Videos in Discover, Saved and Continue watching that don't know their language yet get it (once; 50 per request). */
function lang_backfill(): void {
    $s = load_state(); $key = (string)($s['secrets']['yt'] ?? ''); if ($key === '') return;
    $need = [];
    foreach ([$s['feed']['items'], $s['discover']['items'] ?? [], $s['watchlist'], array_values($s['started'] ?? [])] as $list) foreach ($list as $v) if (!array_key_exists('lang', $v) && !empty($v['vid'])) $need[$v['vid']] = $v['title'] ?? '';
    $durNeed = []; foreach ($s['ratings'] as $r) if ($r['kind'] !== 'hidden' && !array_key_exists('dur', $r)) $durNeed[$r['vid']] = true; // ratings from before 0.16 have no length
    if (!$need && !$durNeed) return;
    $need = array_slice($need, 0, 600, true); foreach ($durNeed as $vid => $_) $need[$vid] ??= '';
    try { $meta = video_meta(array_keys($need), $key); } catch (Throwable) { return; }
    if (!$meta) return; // YouTube didn't answer (quota, network): try again later instead of settling on the title alone
    $langs = []; foreach ($need as $vid => $t) $langs[$vid] = $meta[$vid]['lang'] ?? title_lang($t); // missing: deleted or private
    $durs = []; foreach ($durNeed as $vid => $_) $durs[$vid] = (int)($meta[$vid]['dur'] ?? 0);
    mutate(function (array &$x) use ($langs, $durs) {
        foreach ($x['ratings'] as &$r) if (isset($durs[$r['vid']]) && !array_key_exists('dur', $r)) $r['dur'] = $durs[$r['vid']]; unset($r);
        foreach ($x['feed']['items'] as &$v) if (isset($langs[$v['vid']])) $v['lang'] = $langs[$v['vid']]; unset($v);
        foreach ($x['discover']['items'] as &$v) if (isset($langs[$v['vid']])) $v['lang'] = $langs[$v['vid']]; unset($v);
        foreach ($x['watchlist'] as &$v) if (isset($langs[$v['vid']])) $v['lang'] = $langs[$v['vid']]; unset($v);
        foreach ($x['started'] as &$v) if (isset($langs[$v['vid']])) $v['lang'] = $langs[$v['vid']]; unset($v);
    });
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
                'lang' => video_lang($it['snippet']),
            ];
        }
    }
    return $out;
}

function ok_video(array $v, array $s): bool {
    return $v['live'] === 'none' && $v['dur'] >= $s['settings']['minDur'] * 60 && stripos($v['title'], '#shorts') === false;
}

/** A one-off search for a specific video: longer videos only, in YouTube's order. Costs about 100 quota units. */
function search_videos(array $s, string $q): array {
    $key = need_yt($s); $q = str_clean($q, 120);
    if ($q === '') throw new RuntimeException('Type what you\'re looking for.');
    $ids = [];
    foreach (yt_one('search', ['part' => 'snippet', 'type' => 'video', 'q' => $q, 'maxResults' => 25, 'videoEmbeddable' => 'true'], $key)['items'] ?? [] as $it) if (!empty($it['id']['videoId'])) $ids[] = $it['id']['videoId'];
    $meta = $ids ? video_meta($ids, $key) : [];
    $out = [];
    foreach ($ids as $vid) if (isset($meta[$vid]) && ok_video($meta[$vid], $s)) $out[] = $meta[$vid];
    return array_slice($out, 0, 20);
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
function channel_uploads(array $channelIds, string $key, int $n = 10): array { // 10 costs the same quota as 6
    $ids = []; $fails = 0; $retry = []; $missing = []; $ok = [];
    $urls = [];
    foreach ($channelIds as $cid) $urls[$cid] = yt_url('playlistItems', ['part' => 'contentDetails', 'playlistId' => 'UULF' . substr($cid, 2), 'maxResults' => $n], $key);
    foreach (http_get_multi($urls) as $cid => $r) {
        if ($r['code'] === 200) { $ok[] = $cid; foreach ($r['json']['items'] ?? [] as $it) $ids[$it['contentDetails']['videoId']] = $cid; }
        else $retry[$cid] = yt_url('playlistItems', ['part' => 'contentDetails', 'playlistId' => 'UU' . substr($cid, 2), 'maxResults' => $n + 4], $key);
    }
    foreach (http_get_multi($retry) as $cid => $r) {
        if ($r['code'] === 200) { $ok[] = $cid; foreach ($r['json']['items'] ?? [] as $it) $ids[$it['contentDetails']['videoId']] = $cid; }
        else { $fails++; if ($r['code'] === 404) $missing[] = $cid; } // 404: the channel or its uploads are gone (not quota or network trouble)
    }
    return [$ids, $fails, $missing, $ok];
}

function refresh_feed(array $s): array {
    $key = need_yt($s);
    [$ids, $fails, $missing, $ok] = channel_uploads(array_column($s['channels'], 'id'), $key);
    $cut = time() - $s['settings']['maxAge'] * 86400;
    $meta = video_meta(array_keys($ids), $key); $titles = [];
    foreach ($meta as $v) if (($v['channelId'] ?? '') !== '' && ($v['channel'] ?? '') !== '') $titles[$v['channelId']] ??= $v['channel'];
    $items = array_values(array_filter($meta, fn($v) => ok_video($v, $s) && strtotime($v['published']) >= $cut));
    usort($items, fn($a, $b) => strcmp($b['published'], $a['published']));
    return ['at' => time(), 'items' => $items, 'fails' => $fails, 'missing' => $missing, 'ok' => $ok, 'titles' => $titles];
}

/** Store a refreshed feed; channels take their current names, and ones that can't be found are marked with the date it started. */
function apply_feed(array &$s, array $feed): void {
    $missing = array_flip($feed['missing'] ?? []); $ok = array_flip($feed['ok'] ?? []); $titles = $feed['titles'] ?? [];
    foreach ($s['channels'] as &$c) {
        if (isset($titles[$c['id']])) $c['title'] = str_clean($titles[$c['id']], 200);
        if (isset($missing[$c['id']])) $c['missing'] ??= time(); elseif (isset($ok[$c['id']])) unset($c['missing']); // other errors leave the mark as it is
    }
    unset($c, $feed['titles'], $feed['ok']);
    usort($s['channels'], fn($x, $y) => strcasecmp($x['title'], $y['title']));
    // Videos stay in the feed until you watch them, hide them or unfollow their channel: a refresh only adds and updates
    $followed = array_flip(array_column($s['channels'], 'id')); $byVid = [];
    foreach (array_merge($feed['items'], $s['feed']['items'] ?? []) as $v) {
        if (isset($byVid[$v['vid']]) || !isset($followed[$v['channelId'] ?? ''])) continue;
        if (!empty($s['watched'][$v['vid']]) || isset($s['dismissed'][$v['vid']])) continue;
        $byVid[$v['vid']] = $v;
    }
    $items = array_values($byVid);
    usort($items, fn($a, $b) => strcmp($b['published'] ?? '', $a['published'] ?? ''));
    $feed['items'] = array_slice($items, 0, 600);
    $s['feed'] = $feed;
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

/* ---------------- micro-genre register ----------------
 * A lasting register of themes and micro-genres. Every round Claude only edits it
 * (assigns new videos and channels, adds a few genres, merges duplicates); the server
 * caps the changes and calculates strength from real watch data, so the map evolves slowly.
 */

/* Colorways: eight theme colors in order (the first is also the app's main color, light and dark variant), the same brightness within each set. */
const PALETTES = [
    'ultramarine' => ['name' => 'Ultramarine', 'colors' => ['#7393ee', '#de7949', '#2eb27a', '#d871a1', '#b79406', '#00a9cd', '#b07fda', '#7fa841', '#e2615f', '#a08a6c'], 'hl' => ['#3f5cf2', '#5470ff'], 'ink' => ['#ffffff', '#ffffff']],
    'neon' => ['name' => 'Neon', 'colors' => ['#ff96d3', '#02e36a', '#00d7e0', '#cfc200', '#ffa666', '#c3affe', '#09dcb8', '#ffa098', '#6fa8ff', '#b4f000'], 'hl' => ['#de00a2', '#ff5dc4'], 'ink' => ['#ffffff', '#ffffff']],
    'greyscale' => ['name' => 'Greyscale', 'colors' => ['#868686', '#d7d7d7', '#4d4d4d', '#b1b1b1', '#696969', '#ebebeb', '#9e9e9e', '#383838', '#c4c4c4', '#5c5c5c'], 'hl' => ['#6e6e73', '#98989d'], 'ink' => ['#ffffff', '#ffffff']],
];
const THEME_COLORS = PALETTES['ultramarine']['colors'];
// before colorways, themes stored a color; this maps those to their position in the new order
const OLD_THEME_COLORS = ['#5470FF' => 0, '#9B7BFF' => 6, '#F06A35' => 1, '#1D9E75' => 2, '#D9A400' => 4, '#E0457B' => 3, '#2BA3D6' => 5, '#7A9A2E' => 7];
function palette(array $s): array { return PALETTES[$s['settings']['palette'] ?? ''] ?? PALETTES['ultramarine']; }

function slug(string $prefix, string $label): string {
    $x = strtolower(trim((string)preg_replace('/[^a-z0-9]+/i', '-', iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $label) ?: $label), '-'));
    return $prefix . substr($x !== '' ? $x : bin2hex(random_bytes(3)), 0, 40);
}

/** Short references (c1, v1 …) for channels and videos, so Claude can assign them without long ids. */
function prompt_refs(array $s): array {
    $refs = []; $n = 0;
    foreach (array_slice($s['channels'], 0, 150) as $c) $refs['c' . (++$n)] = ['type' => 'c', 'id' => $c['id'], 'title' => $c['title']];
    $seen = []; $m = 0;
    $add = function (string $vid, string $t, string $c, string $cid, string $note, array $extra = []) use (&$refs, &$seen, &$m) {
        if ($vid === '' || isset($seen[$vid]) || $m >= 150) return;
        $seen[$vid] = 1; $refs['v' . (++$m)] = ['type' => 'v', 'id' => $vid, 'title' => $t, 'channel' => $c, 'cid' => $cid, 'note' => $note] + $extra;
    };
    foreach (array_slice($s['history'], 0, 50) as $h) {
        $v = $s['votes'][$h['vid']]['v'] ?? 0;
        $add($h['vid'], $h['title'], $h['channel'], '', max(1, (int)round($h['secs'] / 60)) . ' min watched' . (!empty($h['intent']) ? ', reason: ' . $h['intent'] : '') . ($v > 1 ? ', rated really good' : ($v >= 1 ? ', rated worth it' : ($v > 0 ? ', rated okay' : ($v < 0 ? ', rated not worth it' : '')))));
    }
    $votes = $s['votes']; uasort($votes, fn($a, $b) => ($b['at'] ?? 0) <=> ($a['at'] ?? 0));
    foreach (array_slice($votes, 0, 40, true) as $vid => $v) $add((string)$vid, $v['t'] ?? '', $v['c'] ?? '', $v['cid'] ?? '', ($v['v'] > 1 ? 'loved' : ($v['v'] >= 1 ? 'liked' : ($v['v'] > 0 ? 'found it okay, nothing more' : 'disliked'))) . (!empty($v['q']) ? ' (found via "' . $v['q'] . '")' : ''));
    foreach (array_slice($s['watchlist'], 0, 15) as $w) $add($w['vid'], $w['title'] ?? '', $w['channel'] ?? '', $w['channelId'] ?? '', 'saved for later' . (!empty($w['why']) ? ': ' . $w['why'] : ''));
    $n = 0; foreach (array_reverse($s['taste']['videos'] ?? [], true) as $vid => $v) { // placed loosely: shown again, so they can move to a better micro-genre
        if (empty($v['loose']) || $n >= 30) continue; $n++;
        $add((string)$vid, $v['t'] ?? '', $v['c'] ?? '', '', 'placed loosely', ['loose' => true]);
    }
    $dis = $s['dismissed']; uasort($dis, fn($a, $b) => ($b['at'] ?? 0) <=> ($a['at'] ?? 0));
    foreach (array_slice($dis, 0, 20, true) as $vid => $d) if (!empty($d['t'])) $add((string)$vid, $d['t'], $d['c'] ?? '', '', 'marked not interested');
    return $refs;
}

function query_scores(array $s): array {
    $sc = [];
    foreach ($s['votes'] as $v) if (!empty($v['q']) && ($v['v'] >= 1 || $v['v'] < 0)) { $sc[$v['q']] ??= [0, 0]; $sc[$v['q']][$v['v'] > 0 ? 0 : 1]++; } // "okay" counts for neither
    return $sc;
}

/** Returns [prompt text, refs]. Save the refs before sending, so the reply can be applied later. */
function build_prompt(array $s): array {
    $T = $s['taste']; $refs = prompt_refs($s); $first = !$T['genres'];
    $assignedV = $T['videos']; $assignedC = [];
    foreach ($T['genres'] as $g) foreach ($g['ch'] as $cid => $_) $assignedC[$cid] = 1;
    $view = taste_view($s); $sc = query_scores($s);
    $L = [];
    $L[] = "You help one person use YouTube deliberately. They follow a small, hand-picked list of channels, avoid Shorts and algorithmic feeds, and get a few well-chosen picks each week from channels they don't follow yet. You maintain a lasting register of their interests: broad themes, and specific micro-genres inside them (like Spotify's micro-genres, e.g. \"vintage synth repair\" or \"alpine trail building\"). The register is refined over time, never rewritten.";
    $L[] = 'Today: ' . date('l, j F Y') . ' · round ' . ($T['round'] + 1);
    if ($s['settings']['interests'] !== '') { $L[] = "\n## In their own words (counts more than anything inferred)"; $L[] = $s['settings']['interests']; }
    if (($T['wish'] ?? '') !== '') { $L[] = "\n## Their wish for this round (serve it first: give it at least two searches; if it's an interest the register doesn't have yet, start a micro-genre for it, or a seed if you're unsure)"; $L[] = $T['wish']; }

    $L[] = "\n## Register: themes";
    if (!$T['themes']) $L[] = '(empty, create the first themes)';
    foreach ($T['themes'] as $t) $L[] = "- {$t['id']}: {$t['label']}";
    $L[] = "\n## Register: micro-genres (strength is calculated from their real viewing, 1–5)";
    if (!$view['genres'] && !$view['hidden']) $L[] = '(empty, create the first micro-genres)';
    foreach (array_merge($view['genres'], $view['hidden']) as $g) {
        $qs = array_map(fn($q) => '"' . $q['q'] . '"' . (($q['up'] + $q['down']) ? " ({$q['up']} up/{$q['down']} down)" : ''), $g['queries']);
        $L[] = "- {$g['id']}: {$g['label']} [" . implode(', ', $g['themes']) . "] · {$g['status']} · strength {$g['strength']} · since {$g['since']}"
            . ($g['channels'] ? ' · channels: ' . implode(', ', array_slice($g['channels'], 0, 5)) : '') . ($qs ? ' · searches: ' . implode(', ', $qs) : '')
            . (!empty($g['hidden']) ? ' · HIDDEN BY THEM: never suggest' : '') . (!empty($g['locked']) ? ' · name set by them, keep it' : '')
            . (($g['w'] ?? 0) > 0 ? ' · MORE, set by them: about twice its usual share of searches' : (($g['w'] ?? 0) < 0 ? ' · LESS, set by them: one search at most, often none' : ''));
    }

    $seeds = array_filter($T['genres'], fn($g) => !empty($g['seed']) && $g['status'] !== 'archived');
    if ($seeds) {
        $L[] = "\n## Seeds: micro-genres with a single video so far (not on their map yet; a second video or a channel makes one real)";
        foreach ($seeds as $g) $L[] = "- {$g['id']}: {$g['label']} [" . implode(', ', $g['themes']) . "] · with: " . implode('; ', array_map(fn($v) => $T['videos'][$v]['t'] ?? $v, array_slice($g['vids'], 0, 3)));
    }
    $newC = []; $knownC = []; $newV = []; $knownV = 0; $looseV = [];
    $gl = fn($ids) => implode(', ', array_map(fn($id) => $T['genres'][$id]['label'] ?? $id, $ids));
    $todoV = []; $todoC = []; foreach ($refs as $x) { if ($x['type'] === 'c' && !isset($assignedC[$x['id']])) $todoC[] = $x['id']; if ($x['type'] === 'v' && (!isset($assignedV[$x['id']]) || !empty($assignedV[$x['id']]['loose']))) $todoV[] = $x['id']; }
    $info = info_refresh($s, $todoV, $todoC); // what YouTube says about the unsorted ones: category, tags, the start of the description
    foreach ($refs as $r => $x) {
        if ($x['type'] === 'c') { if (isset($assignedC[$x['id']])) $knownC[] = $x['title']; else $newC[] = "$r: {$x['title']}" . info_line($info, 'c', $x['id']); }
        elseif (!empty($assignedV[$x['id']]['loose'])) $looseV[] = "$r: {$x['title']} — {$x['channel']} · now loosely in: " . $gl($T['videos'][$x['id']]['loose'] ?? []) . info_line($info, 'v', $x['id']);
        else { if (isset($assignedV[$x['id']])) $knownV++; else $newV[] = "$r: {$x['title']} — {$x['channel']} · {$x['note']}" . info_line($info, 'v', $x['id']); }
    }
    $L[] = "\n## " . ($first ? 'Channels they follow' : 'Channels not assigned to any micro-genre yet');
    $L[] = $newC ? implode("\n", $newC) : '(none)';
    $L[] = "\n## " . ($first ? 'Videos they watched, rated, saved or rejected (newest first)' : 'New videos since the last round (watched, rated, saved or rejected)');
    $L[] = $newV ? implode("\n", $newV) : '(none)';
    if ($looseV) { $L[] = "\n## Placed loosely (assign one again only if a micro-genre now fits it clearly better; otherwise leave it out)"; $L[] = implode("\n", $looseV); }
    if (!$first) $L[] = "\n(" . count($knownC) . " channels and $knownV recent videos are already assigned and not repeated here.)";
    if ($s['discover']['avoid']) $L[] = "\nPreviously noted to avoid: " . implode(', ', $s['discover']['avoid']);

    $caps = $first ? 'Create 3–6 themes and 8–16 micro-genres that cover the data well.' : 'Change little: at most 3 new micro-genres (only when at least two references support one and no existing genre fits), at most 2 new themes (and never more than ' . count(THEME_COLORS) . ' themes in total; there are ' . count($s['taste']['themes']) . ' now, so when full, fit new micro-genres into existing themes or merge two themes), at most 2 merges, at most 3 seeds. Never delete; keep ids; keep names they set.';
    $iw = json_encode($s['intentWords'], JSON_UNESCAPED_UNICODE);
    $L[] = <<<TXT

## Your task
1. Refine the register. $caps Micro-genres are specific, lowercase, 2–5 words. Themes are lowercase, 2–3 words. Each micro-genre belongs to 1 or 2 themes (2 only when it genuinely bridges them).
2. Assign each reference listed above (c… and v…) to exactly one micro-genre: its home, what it's mostly about. A single video may have a different home than its channel when it's about something else. Every video they watched, rated, saved or started gets a place: when it fits a micro-genre only roughly, assign it anyway with "loose": true. When nothing fits even roughly, start a seed (a genres_new entry with "seed": true and just that video in refs) and also assign the video loosely to the closest micro-genre. When a reference fits an existing seed, assign it to the seed. Assign every channel the same way, unless their reactions to it are clearly negative. Skip only videos marked not interested or disliked, unless one clarifies a genre to avoid. The YouTube category, tags and "about" text come from YouTube and help you see what a video or channel is really about.
3. Write 8 YouTube searches for longer videos (not Shorts) from channels they don't follow yet, each tied to one micro-genre: 5 for strong genres, 2 adjacent, 1 wildcard. Specific (3–6 words), the way a person types into YouTube, in whichever language finds the best content. Keep searches that were liked, replace disliked ones. Never search for hidden genres.
4. Note a few things to avoid, if the data shows any.
5. Freshen the words on their "why are you watching" field: 3 per corner, lowercase, 1–3 words, at most 16 characters. Corners: relaxed + for the mind, focused + for the mind, relaxed + for the feeling, focused + for the feeling. Keep the meaning of each corner, vary the words. Current: $iw

Reply with JSON only, no other text, in exactly this shape (leave arrays empty when nothing changes):
{"themes_new":[{"id":"t-…","label":"…"}],
 "genres_new":[{"id":"g-…","label":"…","themes":["t-…"],"why":"one sentence on the evidence","refs":["v3","c12"],"seed":false}],
 "genres_update":[{"id":"g-…","label":"…","themes":["t-…"],"why":"…"}],
 "merge":[{"from":"g-…","into":"g-…","reason":"…"}],
 "assign":[{"ref":"v3","genres":["g-…"],"loose":false}],
 "queries":[{"genre":"g-…","q":"…","why":"one short sentence addressed to them","kind":"core|adjacent|wildcard"}],
 "avoid":["…"],
 "intent_words":{"relaxed_mind":["…","…","…"],"focused_mind":["…","…","…"],"relaxed_feeling":["…","…","…"],"focused_feeling":["…","…","…"]}}
TXT;
    return [implode("\n", $L), $refs];
}

function parse_plan(string $text): array {
    $a = strpos($text, '{'); $b = strrpos($text, '}');
    $j = ($a !== false && $b !== false) ? json_decode(substr($text, $a, $b - $a + 1), true) : null;
    if (!is_array($j) || empty($j['queries']) || !is_array($j['queries'])) throw new RuntimeException('Could not read the reply. Paste the whole JSON answer from Claude.');
    $qs = [];
    foreach (array_slice($j['queries'], 0, 12) as $q) {
        if (!is_array($q)) continue;
        $t = str_clean($q['q'] ?? '', 120);
        if ($t !== '') $qs[] = ['q' => $t, 'why' => str_clean($q['why'] ?? '', 300), 'kind' => str_clean($q['kind'] ?? '', 20), 'g' => str_clean($q['genre'] ?? '', 60)];
    }
    if (!$qs) throw new RuntimeException('The reply contained no search queries.');
    $arr = fn($k) => array_values(array_filter((array)($j[$k] ?? []), 'is_array'));
    return ['persona' => str_clean($j['summary'] ?? ($j['persona'] ?? ''), 4000), 'queries' => $qs, 'avoid' => array_map(fn($x) => str_clean($x, 120), array_slice((array)($j['avoid'] ?? []), 0, 12)),
            'intentWords' => intent_words($j['intent_words'] ?? null),
            'taste' => ['themes_new' => $arr('themes_new'), 'genres_new' => $arr('genres_new'), 'genres_update' => $arr('genres_update'), 'merge' => $arr('merge'), 'assign' => $arr('assign')]];
}

/* ---------------- re-sort ---------------- */
// Between rounds: Claude sees the whole register with what's in it now (channels you follow, single videos from other channels,
// loose fits and seeds), each with what YouTube says about it, and may move a limited number of things, rename, merge and split.

function resort_refs(array $s): array {
    $T = $s['taste']; $refs = []; $n = 0; $m = 0;
    $in = function (string $type, string $id) use ($T) { $out = [];
        foreach ($T['genres'] as $g) if ($g['status'] !== 'archived' && ($type === 'c' ? isset($g['ch'][$id]) : in_array($id, $g['vids'], true))) $out[] = $g['id'];
        return $out; };
    foreach ($s['channels'] as $c) $refs['c' . (++$n)] = ['type' => 'c', 'id' => $c['id'], 'title' => $c['title'], 'now' => $in('c', $c['id'])];
    $followed = array_flip(array_column($s['channels'], 'id')); $byTitle = array_flip(array_map('mb_strtolower', array_column($s['channels'], 'title')));
    $pick = [];
    foreach (array_reverse($T['videos'], true) as $vid => $v) { // newest sortings last in the list, so walk backwards
        $mine = isset($byTitle[mb_strtolower($v['c'] ?? '')]);
        $special = !empty($v['loose']) || array_filter($v['g'] ?? [], fn($id) => !empty($T['genres'][$id]['seed']));
        if (($special || !$mine) && count($pick) < 150) $pick[(string)$vid] = $v; // videos from followed channels go with their channel
    }
    foreach ($pick as $vid => $v) $refs['v' . (++$m)] = ['type' => 'v', 'id' => $vid, 'title' => $v['t'] ?? '', 'channel' => $v['c'] ?? '', 'now' => $in('v', $vid), 'loose' => $v['loose'] ?? []];
    return $refs;
}

function build_resort_prompt(array $s): array {
    $T = $s['taste']; $refs = resort_refs($s); $view = taste_view($s);
    $str = array_column($view['genres'], 'strength', 'id');
    $info = info_refresh($s, array_values(array_map(fn($x) => $x['id'], array_filter($refs, fn($x) => $x['type'] === 'v'))), array_values(array_map(fn($x) => $x['id'], array_filter($refs, fn($x) => $x['type'] === 'c'))));
    $gl = fn($ids, $loose = []) => $ids ? implode(', ', array_map(fn($id) => $id . (in_array($id, $loose, true) ? ' (loose)' : ''), $ids)) : 'none';
    $L = [];
    $L[] = 'You help one person use YouTube deliberately. Their viewing is sorted into themes and micro-genres. This is a re-sort: look at the whole register with everything that is in it now, and improve how things are sorted. Most of it is probably fine; change only what is clearly better another way.';
    $L[] = 'Today: ' . date('l, j F Y');
    $L[] = "\n## Themes";
    foreach ($T['themes'] as $t) $L[] = "- {$t['id']}: {$t['label']}";
    $L[] = "\n## Micro-genres";
    foreach ($T['genres'] as $g) {
        if ($g['status'] === 'archived') continue;
        $L[] = "- {$g['id']}: {$g['label']} [" . implode(', ', $g['themes']) . '] · ' . count($g['ch']) . ' channels, ' . count($g['vids']) . ' videos' . (!empty($g['loose']) ? ' (' . count($g['loose']) . ' loosely)' : '')
            . (!empty($g['seed']) ? ' · SEED (one video so far, not on their map)' : (isset($str[$g['id']]) ? " · strength {$str[$g['id']]}" : ''))
            . (!empty($g['hidden']) ? ' · HIDDEN BY THEM' : '') . (!empty($g['locked']) ? ' · name set by them, keep it' : '');
    }
    $L[] = "\n## Channels they follow, with their micro-genres now";
    foreach ($refs as $r => $x) if ($x['type'] === 'c') $L[] = "$r: {$x['title']} · now: " . $gl($x['now']) . (count($x['now']) > 1 ? ' (in two: give it one home)' : '') . info_line($info, 'c', $x['id']);
    $L[] = "\n## Single videos (from channels they don't follow, loose fits and seeds), with their micro-genres now";
    foreach ($refs as $r => $x) if ($x['type'] === 'v') $L[] = "$r: {$x['title']} — {$x['channel']} · now: " . $gl($x['now'], $x['loose']) . info_line($info, 'v', $x['id']);
    $L[] = <<<TXT

## Your task
Improve the sorting, within these limits:
- Move at most 30 channels or videos. Each channel and each video has exactly one micro-genre, its home; a move gives it a new one. Mark "loose": true when the fit is only rough.
- Rename at most 5 micro-genres, only where the name no longer says what is in them. Keep names set by them.
- Merge at most 3 pairs of micro-genres that are really the same thing.
- Split a micro-genre that holds two clearly different things: create a new one (at most 3 new, each with at least two references or one channel) and move its part there.
- A seed with a fitting second reference becomes a real micro-genre by itself; you may also merge a seed into a micro-genre.
- Never delete; keep ids; leave hidden micro-genres alone; don't create themes.
The YouTube category, tags and "about" text come from YouTube and help you see what a video or channel is really about.

Reply with JSON only, no other text, in exactly this shape (leave arrays empty when nothing should change):
{"moves":[{"ref":"c4","genres":["g-…"],"loose":false}],
 "genres_new":[{"id":"g-…","label":"…","themes":["t-…"],"why":"one sentence","refs":["v3","c12"]}],
 "genres_update":[{"id":"g-…","label":"…","why":"…"}],
 "merge":[{"from":"g-…","into":"g-…","reason":"…"}],
 "summary":"one or two plain sentences for them about what you changed and why"}
TXT;
    return [implode("\n", $L), $refs];
}

function parse_resort(string $text): array {
    $a = strpos($text, '{'); $b = strrpos($text, '}');
    $j = ($a !== false && $b !== false) ? json_decode(substr($text, $a, $b - $a + 1), true) : null;
    if (!is_array($j) || !isset($j['moves'])) throw new RuntimeException('Could not read the reply. Paste the whole JSON answer from Claude.');
    $arr = fn($k) => array_values(array_filter((array)($j[$k] ?? []), 'is_array'));
    return ['summary' => (string)($j['summary'] ?? ''), 'queries' => [],
            'taste' => ['genres_new' => array_map(fn($g) => ['seed' => false] + $g, $arr('genres_new')), 'genres_update' => array_map(fn($u) => array_diff_key($u, ['themes' => 1]), $arr('genres_update')), 'merge' => $arr('merge'), 'assign' => $arr('moves')]];
}

/** A re-sort: prompt → Claude (or a pasted reply) → changes. Returns the log entry. */
function run_resort(?string $reply): array {
    $s = load_state();
    if (!$s['taste']['genres']) throw new RuntimeException('Your taste map starts with the first round of picks.');
    if ($reply === null) {
        [$prompt, $refs] = build_resort_prompt($s);
        mutate(function (array &$x) use ($refs) { $x['taste']['resortRefs'] = $refs; });
        $reply = call_claude($s, $prompt);
    } elseif (!($s['taste']['resortRefs'] ?? [])) throw new RuntimeException('Copy the re-sort prompt first, then paste Claude\'s reply.');
    $plan = parse_resort($reply);
    return mutate(function (array &$x) use ($plan) { apply_taste($x, $plan, true); return $x['taste']['log'][0]; });
}

/** Apply Claude's edits to the register, within limits. Returns a short summary of what changed. */
function apply_taste(array &$s, array $plan, bool $resort = false): array {
    $T = &$s['taste']; $refs = $resort ? ($T['resortRefs'] ?? []) : ($T['refs'] ?? []); $now = time(); $first = !$T['genres'];
    $cap = $first ? ['themes' => 6, 'genres' => 18, 'merge' => 0, 'seeds' => 3, 'renames' => 99]
        : ($resort ? ['themes' => 0, 'genres' => 3, 'merge' => 3, 'seeds' => 3, 'renames' => 5, 'moves' => 30] : ['themes' => 2, 'genres' => 3, 'merge' => 2, 'seeds' => 3, 'renames' => 99]);
    $born = $resort ? $T['round'] : $T['round'] + 1; // a re-sort happens between rounds
    $d = $plan['taste'] ?? []; $log = ['new' => [], 'merged' => [], 'themes' => [], 'seeds' => [], 'promoted' => [], 'moved' => [], 'renamed' => [], 'loose' => [],
        // the same changes by id: names change with a rename, ids never do, so the history keeps its colors
        'ids' => ['new' => [], 'seeds' => [], 'promoted' => [], 'renamed' => [], 'merged' => [], 'themes' => []]];
    $live = function ($id) use (&$T) { return is_string($id) && $id !== '' && isset($T['genres'][$id]['status']) && $T['genres'][$id]['status'] !== 'archived'; };
    $validThemes = function ($ts) use (&$T) { return array_values(array_slice(array_unique(array_filter(array_map('strval', (array)$ts), function ($t) use (&$T) { return isset($T['themes'][$t]); })), 0, 2)); };

    foreach ($d['themes_new'] ?? [] as $t) {
        if (count($log['themes']) >= $cap['themes'] || count($T['themes']) >= count(THEME_COLORS)) break; // one color per theme
        $label = strtolower(str_clean($t['label'] ?? '', 40)); if ($label === '') continue;
        foreach ($T['themes'] as $ex) if ($ex['label'] === $label) continue 2;
        $id = str_starts_with((string)($t['id'] ?? ''), 't-') ? slug('t-', substr($t['id'], 2)) : slug('t-', $label);
        while (isset($T['themes'][$id])) $id .= '-2';
        $ci = 0; while (in_array($ci, array_column($T['themes'], 'ci'), true)) $ci++; // first free position
        $T['themes'][$id] = ['id' => $id, 'label' => $label, 'ci' => $ci, 'since' => $now];
        $log['themes'][] = $label; $log['ids']['themes'][] = $id;
    }
    // A reference's first assignment in this reply replaces where it was before (a loose fit, or its place before a re-sort);
    // further ones add to it, up to 2 micro-genres. Loose fits are marked per genre; a seed is never a loose fit.
    $done = [];
    $unplace = function (array $x) use (&$T) {
        foreach ($T['genres'] as &$g) {
            if ($x['type'] === 'c') unset($g['ch'][$x['id']]);
            else { $g['vids'] = array_values(array_diff($g['vids'], [$x['id']])); if (!empty($g['loose'])) $g['loose'] = array_values(array_diff($g['loose'], [$x['id']])); }
        }
        unset($g);
    };
    $assign = function (string $ref, array $gids, bool $loose = false) use (&$T, $refs, &$live, &$done, $unplace) {
        $x = $refs[$ref] ?? null; if (!$x) return false;
        $gids = array_values(array_unique(array_filter($gids, $live))); if (!$gids) return false;
        // One home each: a channel or video sits in exactly one micro-genre. The one exception is a seed's video, which also sits
        // loosely in the closest real micro-genre until the seed grows. A later assignment in the same reply replaces an earlier one.
        $prev = isset($done[$ref]) && $x['type'] === 'v' ? ($T['videos'][$x['id']] ?? null) : null;
        $unplace($x); $done[$ref] = true;
        $isSeed = fn($id) => !empty($T['genres'][$id]['seed']);
        $cand = array_values(array_unique(array_merge($gids, $prev['g'] ?? [])));
        $seedG = current(array_filter($cand, $isSeed)) ?: null; $real = current(array_filter($cand, fn($id) => !$isSeed($id))) ?: null;
        $all = $x['type'] === 'c' ? [$gids[0]] : ($seedG && in_array($seedG, $gids, true) ? array_values(array_filter([$seedG, $real])) : ($seedG && !$real ? [$seedG] : array_values(array_filter([$real ?? $gids[0], $seedG && $prev ? $seedG : null]))));
        $all = array_values(array_unique(array_filter($all)));
        $lo = $x['type'] === 'v' ? array_values(array_filter($all, fn($id) => !$isSeed($id) && (($seedG && in_array($seedG, $all, true)) || ($loose && in_array($id, $gids, true)) || (!in_array($id, $gids, true) && in_array($id, $prev['loose'] ?? [], true))))) : [];
        foreach ($all as $gid) {
            if ($x['type'] === 'c') $T['genres'][$gid]['ch'][$x['id']] = $x['title'];
            else {
                if (!in_array($x['id'], $T['genres'][$gid]['vids'], true)) $T['genres'][$gid]['vids'][] = $x['id'];
                $T['genres'][$gid]['vids'] = array_slice($T['genres'][$gid]['vids'], -150);
                $T['genres'][$gid]['loose'] = array_values(array_intersect(array_unique(array_merge($T['genres'][$gid]['loose'] ?? [], in_array($gid, $lo, true) ? [$x['id']] : [])), $T['genres'][$gid]['vids']));
            }
            $T['genres'][$gid]['touched'] = true;
        }
        if ($x['type'] === 'v') $T['videos'][$x['id']] = ['t' => $x['title'], 'c' => $x['channel'], 'g' => $all] + (array_intersect($lo, $all) ? ['loose' => array_values(array_intersect($lo, $all))] : []);
        return true;
    };
    foreach ($d['genres_new'] ?? [] as $g) {
        $seed = !empty($g['seed']) && $g['seed'] !== 'false';
        if (count($log[$seed ? 'seeds' : 'new']) >= $cap[$seed ? 'seeds' : 'genres']) continue;
        $label = strtolower(str_clean($g['label'] ?? '', 60)); $themes = $validThemes($g['themes'] ?? []);
        if ($label === '' || !$themes) continue;
        foreach ($T['genres'] as $ex) if ($ex['label'] === $label) continue 2;
        $evid = array_values(array_filter((array)($g['refs'] ?? []), fn($r) => isset($refs[$r])));
        if ($seed ? !$evid : (!$first && count($evid) < 2 && !array_filter($evid, fn($r) => $refs[$r]['type'] === 'c'))) continue; // a seed needs one reference, a micro-genre two or a channel
        $id = str_starts_with((string)($g['id'] ?? ''), 'g-') ? slug('g-', substr($g['id'], 2)) : slug('g-', $label);
        while (isset($T['genres'][$id])) $id .= '-2';
        $T['genres'][$id] = ['id' => $id, 'label' => $label, 'themes' => $themes, 'status' => 'active', 'first' => $now, 'last' => $now, 'rounds' => 0, 'born' => $born,
                             'why' => str_clean($g['why'] ?? '', 300), 'ch' => [], 'vids' => [], 'loose' => [], 'queries' => [], 'locked' => false, 'hidden' => false] + ($seed ? ['seed' => true] : []);
        foreach ($evid as $r) $assign($r, [$id]);
        $T['genres'][$id]['touched'] = true;
        $log[$seed ? 'seeds' : 'new'][] = $label; $log['ids'][$seed ? 'seeds' : 'new'][] = $id;
    }
    foreach ($d['genres_update'] ?? [] as $u) {
        $id = (string)($u['id'] ?? ''); if (!$live($id)) continue;
        $g = &$T['genres'][$id];
        if (!empty($u['label']) && empty($g['locked']) && ($nl = strtolower(str_clean($u['label'], 60))) !== $g['label'] && count($log['renamed']) < $cap['renames']) { $log['renamed'][] = $g['label'] . ' → ' . $nl; $log['ids']['renamed'][] = $id; $g['label'] = $nl; }
        if (!empty($u['themes']) && empty($g['locked'])) { $th = $validThemes($u['themes']); if ($th) $g['themes'] = $th; }
        if (!empty($u['why'])) $g['why'] = str_clean($u['why'], 300);
        unset($g);
    }
    foreach ($d['merge'] ?? [] as $mg) {
        if (count($log['merged']) >= $cap['merge']) break;
        $from = (string)($mg['from'] ?? ''); $into = (string)($mg['into'] ?? '');
        if ($from === $into || !$live($from) || !$live($into) || !empty($T['genres'][$from]['locked'])) continue;
        $T['genres'][$into]['ch'] += $T['genres'][$from]['ch'];
        $T['genres'][$into]['vids'] = array_values(array_unique(array_merge($T['genres'][$into]['vids'], $T['genres'][$from]['vids'])));
        $T['genres'][$into]['loose'] = array_values(array_unique(array_merge($T['genres'][$into]['loose'] ?? [], $T['genres'][$from]['loose'] ?? [])));
        $T['genres'][$from]['status'] = 'archived'; $T['genres'][$from]['mergedInto'] = $into; $T['genres'][$from]['until'] = $now;
        foreach ($T['videos'] as &$v) { foreach (['g', 'loose'] as $k) if (isset($v[$k])) $v[$k] = array_values(array_unique(array_map(fn($x) => $x === $from ? $into : $x, $v[$k]))); } unset($v);
        $log['merged'][] = $T['genres'][$from]['label'] . ' → ' . $T['genres'][$into]['label']; $log['ids']['merged'][] = [$from, $into];
    }
    $glabel = fn($ids) => implode(' + ', array_map(fn($id) => $T['genres'][$id]['label'] ?? $id, $ids));
    foreach ($d['assign'] ?? [] as $a) {
        $ref = (string)($a['ref'] ?? ''); $x = $refs[$ref] ?? null; if (!$x) continue;
        if ($resort) { // a re-sort moves at most a few things, and says what moved where
            $before = $x['type'] === 'c' ? array_keys(array_filter($T['genres'], fn($g) => isset($g['ch'][$x['id']]) && $g['status'] !== 'archived')) : ($T['videos'][$x['id']]['g'] ?? []);
            $wasLoose = $x['type'] === 'v' ? ($T['videos'][$x['id']]['loose'] ?? []) : [];
            if (!isset($done[$ref]) && count($log['moved']) >= $cap['moves']) continue;
        }
        $assign($ref, array_map('strval', (array)($a['genres'] ?? [])), !empty($a['loose']) && $a['loose'] !== 'false');
        if ($resort) {
            $after = $x['type'] === 'c' ? array_keys(array_filter($T['genres'], fn($g) => isset($g['ch'][$x['id']]) && $g['status'] !== 'archived')) : ($T['videos'][$x['id']]['g'] ?? []);
            if ($before != $after) { $log['moved'] = array_values(array_filter($log['moved'], fn($m) => $m['ref'] !== $ref)); $log['moved'][] = ['ref' => $ref, 't' => $x['title'], 'kind' => $x['type'], 'from' => $glabel($before), 'to' => $glabel($after), 'fg' => array_values($before), 'tg' => array_values($after)]; }
            elseif ($x['type'] === 'v' && ($nowLoose = array_values(array_diff($T['videos'][$x['id']]['loose'] ?? [], $wasLoose)))) { // same home, now only a rough fit
                $log['loose'] = array_values(array_filter($log['loose'], fn($m) => $m['ref'] !== $ref)); $log['loose'][] = ['ref' => $ref, 't' => $x['title'], 'kind' => 'v', 'g' => $nowLoose];
            }
        }
    }
    // A seed with a second member becomes a real micro-genre; its videos leave their loose places elsewhere.
    foreach ($T['genres'] as $id => &$g) {
        if (empty($g['seed']) || $g['status'] === 'archived' || count($g['vids']) + count($g['ch']) < 2) continue;
        unset($g['seed']); $g['born'] = $born; $g['touched'] = true; $log['promoted'][] = $g['label']; $log['ids']['promoted'][] = $id;
        foreach ($g['vids'] as $vid) {
            foreach ($T['videos'][$vid]['loose'] ?? [] as $lg) if ($lg !== $id && isset($T['genres'][$lg])) { $T['genres'][$lg]['vids'] = array_values(array_diff($T['genres'][$lg]['vids'], [$vid])); $T['genres'][$lg]['loose'] = array_values(array_diff($T['genres'][$lg]['loose'] ?? [], [$vid])); }
            if (isset($T['videos'][$vid])) { $T['videos'][$vid]['g'] = array_values(array_diff($T['videos'][$vid]['g'], $T['videos'][$vid]['loose'] ?? [])); unset($T['videos'][$vid]['loose']); }
        }
    }
    unset($g);
    if ($resort) {
        foreach ($T['genres'] as &$g) unset($g['touched']); unset($g);
        $T['resortRefs'] = [];
        foreach ($log['moved'] as &$m) unset($m['ref']); unset($m);
        array_unshift($T['log'], ['at' => $now, 'round' => $T['round'], 'kind' => 'resort', 'summary' => str_clean($plan['summary'] ?? '', 1200)] + $log);
        return [];
    }
    // Searches belong to genres; keep the latest ones per genre.
    foreach ($plan['queries'] as &$q) {
        if (!$live($q['g'] ?? '') || !empty($T['genres'][$q['g']]['hidden'])) { $q['g'] = ''; continue; }
        $g = &$T['genres'][$q['g']];
        $g['queries'] = array_values(array_slice(array_unique(array_merge([$q['q']], $g['queries'])), 0, 6));
        $g['touched'] = true; unset($g);
    }
    unset($q);
    foreach ($T['genres'] as &$g) { if (!empty($g['touched'])) { $g['rounds']++; $g['last'] = $now; } unset($g['touched']); } unset($g);
    if (count($T['videos']) > 3000) $T['videos'] = array_slice($T['videos'], -2500, null, true);
    $T['round']++; $T['roundAt'] = $now; $T['refs'] = [];
    if (($T['wish'] ?? '') !== '') { $log['wish'] = $T['wish']; $T['wish'] = ''; } // used once: the History shows what was asked for
    array_unshift($T['log'], ['at' => $now, 'round' => $T['round']] + $log); // the whole log is kept: it's the timeline of your taste
    return $plan['queries'];
}

/** The timeline's thickness, replayed from the whole history: for each day (each week once the history is long), how strong each
 *  of today's micro-genres was at that time, with the same formula as the map. It uses today's sorting, so lines stay consistent. */
function taste_replay(array $s): array {
    $T = $s['taste']; $day = 86400;
    $hist = array_merge($s['history'], archive_load());
    $dates = array_filter(array_column($hist, 'date'), fn($d) => is_string($d) && preg_match(DAY_RE, $d));
    $firstG = $T['genres'] ? min(array_column($T['genres'], 'first')) : time();
    $start = $dates ? min(strtotime(min($dates) . ' 12:00'), $firstG) : $firstG;
    $span = max(1, (int)ceil((time() - $start) / $day));
    $step = $span <= 120 ? 1 : (int)ceil($span / 120);
    $byDate = []; foreach ($hist as $h) if (isset($h['date'])) $byDate[] = [strtotime($h['date'] . ' 12:00'), $h['vid'] ?? '', $h['channel'] ?? '', (float)($h['secs'] ?? 0) / 60];
    $added = []; foreach ($s['watchlist'] as $w) $added[$w['vid']] = (int)($w['added'] ?? 0);
    $follow = []; foreach ($s['channels'] as $c) $follow[$c['id']] = (int)($c['added'] ?? 0);
    $genres = array_filter($T['genres'], fn($g) => $g['status'] !== 'archived' && empty($g['seed']));
    $out = [];
    for ($i = 0; $i <= $span; $i += $step) {
        $t = min(time(), strtotime(date('Y-m-d', $start + $i * $day) . ' 23:59:59'));
        $mins = []; $byChannel = [];
        foreach ($byDate as [$at, $vid, $ch, $m]) {
            if ($at > $t) continue;
            $w = $m * 0.5 ** ((($t - $at) / $day) / 60);
            $mins[$vid] = ($mins[$vid] ?? 0) + $w; $byChannel[$ch] = ($byChannel[$ch] ?? 0) + $w;
        }
        $sc = []; $max = 1;
        foreach ($genres as $g) {
            if ($g['first'] > $t + $day) continue; // not there yet
            $score = 0; $loose = array_flip($g['loose'] ?? []);
            foreach ($g['vids'] as $vid) {
                $w = isset($loose[$vid]) ? 0.4 : 1;
                $score += ($mins[$vid] ?? 0) * $w;
                $v = $s['votes'][$vid] ?? null; if ($v && ($v['at'] ?? 0) <= $t) $score += ($v['v'] > 1 ? 14 : ($v['v'] >= 1 ? 8 : ($v['v'] > 0 ? 2 : -8))) * 0.5 ** ((($t - ($v['at'] ?? $t)) / $day) / 60) * $w;
                if (isset($added[$vid]) && $added[$vid] <= $t) $score += 3 * $w;
            }
            foreach ($g['ch'] as $cid => $title) { if (isset($follow[$cid]) && $follow[$cid] <= $t) $score += 6; $score += ($byChannel[$title] ?? 0) * 0.5; }
            $sc[$g['id']] = max(0.5, $score); $max = max($max, $score);
        }
        $out[] = ['at' => $t, 'g' => array_map(fn($x) => (int)round(1 + 4 * sqrt($x / $max)), $sc)];
    }
    return $out;
}

/** Every micro-genre that ever existed, with when it started and (if merged) ended, for the timeline. */
function taste_timeline(array $T): array {
    $out = [];
    foreach ($T['genres'] as $g) {
        $until = null;
        if ($g['status'] === 'archived') { // older versions didn't note the date of a merge: take it from the log
            $until = $g['until'] ?? null;
            if (!$until) foreach ($T['log'] as $l) foreach ($l['merged'] ?? [] as $m) if (str_starts_with($m, $g['label'] . ' → ')) { $until = $l['at']; break 2; }
            $until ??= $g['last'];
        }
        $out[] = ['id' => $g['id'], 'label' => $g['label'], 'themes' => array_values(array_filter($g['themes'], fn($t) => isset($T['themes'][$t]))), 'first' => $g['first'], 'until' => $until,
                  'into' => isset($g['mergedInto']) ? ($T['genres'][$g['mergedInto']]['label'] ?? '') : '', 'seed' => !empty($g['seed']), 'hidden' => !empty($g['hidden'])];
    }
    usort($out, fn($a, $b) => [$a['first'], $a['label']] <=> [$b['first'], $b['label']]);
    return $out;
}

/** Calculated view of the register: strength, trend and status from real viewing. */
function taste_view(array $s): array {
    $T = $s['taste']; $now = time(); $day = 86400;
    $mins = []; $recent = []; $prior = []; $byChannel = [];
    foreach ($s['history'] as $h) {
        $age = max(0, ($now - strtotime($h['date'] . ' 12:00')) / $day); $m = $h['secs'] / 60;
        $mins[$h['vid']] = ($mins[$h['vid']] ?? 0) + $m * 0.5 ** ($age / 60);
        $byChannel[$h['channel']] = ($byChannel[$h['channel']] ?? 0) + $m * 0.5 ** ($age / 60);
        if ($age < 30) $recent[$h['channel']] = ($recent[$h['channel']] ?? 0) + $m; elseif ($age < 60) $prior[$h['channel']] = ($prior[$h['channel']] ?? 0) + $m;
    }
    $followed = array_flip(array_column($s['channels'], 'id')); $saved = array_flip(array_column($s['watchlist'], 'vid'));
    $sc = query_scores($s); $out = []; $hidden = []; $max = 1;
    $seeds = [];
    foreach ($T['genres'] as $g) {
        if ($g['status'] === 'archived') continue;
        if (!empty($g['seed'])) { $seeds[] = ['id' => $g['id'], 'label' => $g['label'], 'nv' => count($g['vids'])]; continue; } // not on the map until a second video joins
        $score = 0; $r = 0; $p = 0; $loose = array_flip($g['loose'] ?? []);
        foreach ($g['vids'] as $vid) {
            $w = isset($loose[$vid]) ? 0.4 : 1; // a loose fit counts less
            $score += ($mins[$vid] ?? 0) * $w;
            $v = $s['votes'][$vid] ?? null; if ($v) $score += ($v['v'] > 1 ? 14 : ($v['v'] >= 1 ? 8 : ($v['v'] > 0 ? 2 : -8))) * 0.5 ** ((($now - ($v['at'] ?? $now)) / $day) / 60) * $w;
            if (isset($saved[$vid])) $score += 3 * $w;
        }
        foreach ($g['ch'] as $cid => $title) { if (isset($followed[$cid])) $score += 6; $score += ($byChannel[$title] ?? 0) * 0.5; $r += $recent[$title] ?? 0; $p += $prior[$title] ?? 0; }
        $score = max(0.5, $score);
        $item = ['id' => $g['id'], 'label' => $g['label'], 'themes' => array_values(array_filter($g['themes'], fn($t) => isset($T['themes'][$t]))), 'why' => $g['why'],
                 'score' => $score, 'since' => date('M Y', $g['first']), 'first' => $g['first'], 'born' => (int)($g['born'] ?? 1), 'last' => $g['last'], 'rounds' => $g['rounds'],
                 'channels' => array_values($g['ch']), 'cids' => array_keys($g['ch']), 'vids' => array_values($g['vids']), 'nc' => count($g['ch']), 'nv' => count($g['vids']),
                 'queries' => array_map(fn($q) => ['q' => $q, 'up' => $sc[$q][0] ?? 0, 'down' => $sc[$q][1] ?? 0], $g['queries']),
                 'trend' => $r > $p * 1.25 + 5 ? 'rising' : ($p > 5 && $r < $p * 0.6 ? 'fading' : 'steady'),
                 'locked' => !empty($g['locked']), 'hidden' => !empty($g['hidden']), 'w' => max(-1, min(1, (int)($g['w'] ?? 0)))];
        if (!$item['themes']) continue;
        if ($item['hidden']) { $item['status'] = 'hidden'; $item['strength'] = 1; $hidden[] = $item; continue; }
        $max = max($max, $score); $out[] = $item;
    }
    foreach ($out as &$g) {
        $g['strength'] = (int)round(1 + 4 * sqrt($g['score'] / $max));
        $g['status'] = ($g['born'] === $T['round'] && $T['round'] > 1) ? 'new' : (($g['score'] < $max * 0.08 || $now - $g['last'] > 45 * $day) ? 'dormant' : 'active');
        if ($g['status'] === 'new') $g['trend'] = 'new'; elseif ($g['status'] === 'dormant' && $g['trend'] === 'steady') $g['trend'] = 'fading';
        unset($g['score'], $g['born']);
    }
    unset($g);
    usort($out, fn($a, $b) => strcmp($a['id'], $b['id']));
    $pal = palette($s)['colors'];
    return ['themes' => array_values(array_map(fn($t) => ['id' => $t['id'], 'label' => $t['label'], 'ci' => (int)($t['ci'] ?? 0), 'color' => $pal[(int)($t['ci'] ?? 0) % count($pal)]], $T['themes'])), 'genres' => $out, 'hidden' => $hidden,
            'round' => $T['round'], 'roundAt' => $T['roundAt'], 'log' => $T['log'], 'seeds' => $seeds, 'timeline' => taste_timeline($T), 'wish' => (string)($T['wish'] ?? ''),
            'resort' => current(array_filter($T['log'], fn($l) => ($l['kind'] ?? '') === 'resort')) ?: null];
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
            $lists[$i][] = $v + ['why' => $plan['queries'][$i]['why'], 'q' => $plan['queries'][$i]['q'], 'kind' => $plan['queries'][$i]['kind'], 'g' => $plan['queries'][$i]['g'] ?? '', 'src' => 'search'];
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

/** Four corners with three short words each, or null if the reply doesn't have that. */
function intent_words($w): ?array {
    if (!is_array($w)) return null;
    $out = [];
    foreach (array_keys(INTENT_WORDS) as $k) {
        $list = array_values(array_filter(array_map(fn($x) => mb_strtolower(str_clean((string)$x, 16)), array_slice((array)($w[$k] ?? []), 0, 3)), fn($x) => $x !== ''));
        if (count($list) !== 3) return null;
        $out[$k] = $list;
    }
    return $out;
}

function apply_plan(array &$s, array $plan, array $items, string $via): void {
    $queries = apply_taste($s, $plan);
    if (!empty($plan['intentWords'])) $s['intentWords'] = $plan['intentWords'];
    $s['discover'] = ['at' => time(), 'items' => $items, 'queries' => $queries, 'avoid' => $plan['avoid'], 'via' => $via];
}

/** One full round: prompt → Claude (or a pasted reply) → picks → register. */
function run_round(?string $reply, string $via): int {
    $s = load_state();
    need_yt($s);
    if ($reply === null) {
        [$prompt, $refs] = build_prompt($s);
        mutate(function (array &$x) use ($refs) { $x['taste']['refs'] = $refs; });
        $reply = call_claude($s, $prompt);
        $s = load_state();
    } elseif (!$s['taste']['refs']) throw new RuntimeException('Copy the prompt first, then paste Claude\'s reply.');
    $plan = parse_plan($reply);
    $items = build_discover($s, $plan);
    mutate(function (array &$x) use ($plan, $items, $via) { apply_plan($x, $plan, $items, $via); });
    return count($items);
}

/** One entry per video in the ratings history (newest first), so every rating can be undone. */
function rate_log(array &$s, string $vid, string $kind, string $t, string $c, string $src, int $dur = 0): void {
    $s['ratings'] = array_values(array_filter($s['ratings'], fn($r) => $r['vid'] !== $vid));
    array_unshift($s['ratings'], ['vid' => $vid, 'kind' => $kind, 't' => $t, 'c' => $c, 'src' => str_clean($src, 20), 'at' => time()] + ($dur > 0 ? ['dur' => $dur] : [])); // dur: the history shows it for videos rated without watching
    $s['ratings'] = array_slice($s['ratings'], 0, 200);
}

/* ---------------- client view ---------------- */

/** Seconds watched per day and theme over the last 15 days, worked out from the history and the register. */
function watch_by_theme(array $s): array {
    $byG = $byVid = $byCid = $byName = [];
    foreach ($s['taste']['genres'] ?? [] as $gid => $g) {
        if (!empty($g['hidden']) || !empty($g['archived']) || empty($g['themes'])) continue;
        $t = implode('+', array_slice($g['themes'], 0, 2)); // a micro-genre in two themes counts as a mix of both
        $byG[$g['id'] ?? $gid] = $t;
        foreach ($g['vids'] ?? [] as $v) $byVid[$v] ??= $t;
        foreach ($g['ch'] ?? [] as $cid => $name) { $byCid[$cid] ??= $t; $byName[mb_strtolower((string)$name)] ??= $t; }
    }
    $vg = []; // the genre a video was found for, from Discover, Saved and Continue watching
    foreach (array_merge($s['discover']['items'] ?? [], $s['watchlist'] ?? [], array_values($s['started'] ?? [])) as $v) if (!empty($v['g']) && isset($byG[$v['g']])) $vg[$v['vid']] ??= $byG[$v['g']];
    $since = date('Y-m-d', time() - 15 * 86400); $out = [];
    foreach ($s['history'] as $h) {
        if (($h['date'] ?? '') < $since) continue;
        $t = $byG[$h['g'] ?? ''] ?? $byVid[$h['vid'] ?? ''] ?? $vg[$h['vid'] ?? ''] ?? $byCid[$h['cid'] ?? ''] ?? $byName[mb_strtolower($h['channel'] ?? '')] ?? '';
        $out[$h['date']][$t] = ($out[$h['date']][$t] ?? 0) + (int)$h['secs'];
    }
    return $out;
}

function client_state(array $s): array {
    $c = $s;
    unset($c['auth'], $c['secrets'], $c['learn'], $c['learnLog'], $c['persona']);
    $c['byTheme'] = watch_by_theme($s);
    $c['taste'] = taste_view($s);
    $hint = fn($k) => $k === '' ? '' : '…' . substr($k, -4);
    $c['has'] = ['yt' => $s['secrets']['yt'] !== '', 'claude' => $s['secrets']['claude'] !== '', 'gh' => $s['secrets']['gh'] !== '',
                 'ytHint' => $hint($s['secrets']['yt']), 'claudeHint' => $hint($s['secrets']['claude']), 'ghHint' => $hint($s['secrets']['gh'])];
    $c['backups'] = list_backups();
    $c['defaultRepo'] = DEFAULT_REPO;
    $c['cronUrl'] = base_url() . 'cron.php?key=' . $s['auth']['cron'];
    $c['version'] = VERSION;
    $c['palettes'] = PALETTES;
    return $c;
}

function export_state(array $s): array {
    $c = $s;
    unset($c['auth'], $c['secrets']);
    $c['historyArchive'] = archive_load();
    return $c;
}

/* ---------------- side files: history archive and video info ---------------- */
// Both live next to state.php but are written rarely, so the main file (written every few seconds while watching) stays small.

function side_load(string $file, array $default): array {
    if (!is_file($file)) return $default;
    $raw = (string)file_get_contents($file);
    $j = json_decode(substr($raw, strpos($raw, "\n") + 1), true);
    return is_array($j) ? $j + $default : $default;
}
function side_save(string $file, array $data): void {
    ensure_dir();
    $tmp = $file . '.' . bin2hex(random_bytes(4));
    file_put_contents($tmp, GUARD . json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    rename($tmp, $file);
}

/** The whole watch history has no limit: the newest 400 entries stay in the state, older ones move to the archive (newest first). */
function archive_load(): array { return array_values(side_load(ARCHIVE_FILE, [])); }
function history_overflow(array &$s): void {
    if (count($s['history']) <= 450) return; // move in batches of at least 50, so the archive is rewritten rarely
    $old = array_splice($s['history'], 400);
    side_save(ARCHIVE_FILE, array_merge($old, archive_load()));
}

const YT_CATS = ['1' => 'Film & Animation', '2' => 'Autos & Vehicles', '10' => 'Music', '15' => 'Pets & Animals', '17' => 'Sports', '19' => 'Travel & Events', '20' => 'Gaming',
                 '22' => 'People & Blogs', '23' => 'Comedy', '24' => 'Entertainment', '25' => 'News & Politics', '26' => 'Howto & Style', '27' => 'Education', '28' => 'Science & Technology', '29' => 'Nonprofits & Activism'];

/** The useful start of a description: links, hashtags, timestamps, social and sponsor lines removed, then about 300 characters. */
function clean_desc(string $d, int $max = 300): string {
    $keep = [];
    foreach (preg_split('/\R/u', $d) ?: [] as $l) {
        $l = preg_replace('~https?://\S+|www\.\S+~u', '', $l);
        if (preg_match('/^\s*(\d{1,2}:)?\d{1,2}:\d{2}/u', $l) || preg_match('/^\s*[#＃]/u', $l)) continue;
        if (preg_match('/sponsor|affiliate|promo ?code|discount|rabatt|% off|patreon|instagram|twitter|tiktok|facebook|discord|threads|merch|subscribe|abonnier|werbung|anzeige|business inquir|contact|kontakt|スポンサー|提供|チャンネル登録|お仕事|amazon|楽天/iu', $l)) continue;
        $l = preg_replace(['/[#＃][\p{L}\p{N}_]+/u', '/\s+/u', '/^[\s\-–—|:・▼▶►★☆]+|[\s\-–—|:・▼▶►★☆]+$/u'], ['', ' ', ''], $l); // multibyte-safe trim
        if (mb_strlen($l) >= 3) $keep[] = $l;
    }
    $t = implode(' · ', $keep);
    return mb_strlen($t) > $max ? rtrim(mb_substr($t, 0, $max)) . '…' : $t;
}

/** Videos and channels whose info is worth keeping: everything watched, rated, saved, hidden, started or sorted, and all followed channels. */
function info_wanted(array $s): array {
    $v = array_merge(array_column($s['history'], 'vid'), array_column(archive_load(), 'vid'), array_keys($s['votes']), array_column($s['watchlist'], 'vid'),
                     array_keys($s['dismissed']), array_keys($s['started'] ?? []), array_keys($s['taste']['videos'] ?? []));
    return [array_values(array_unique(array_filter(array_map('strval', $v)))), array_values(array_unique(array_column($s['channels'], 'id')))];
}

/** Fetches what's missing (50 per request) and drops what nothing refers to anymore. Never throws: without YouTube the prompt simply has less. */
function info_refresh(array $s, ?array $vids = null, ?array $cids = null, int $maxV = 1000, int $maxC = 200): array {
    $info = side_load(INFO_FILE, ['v' => [], 'c' => []]);
    $key = (string)($s['secrets']['yt'] ?? '');
    $prune = $vids === null; [$wv, $wc] = info_wanted($s); $vids ??= $wv; $cids ??= $wc;
    $needV = array_slice(array_values(array_filter($vids, fn($v) => !isset($info['v'][$v]))), 0, $maxV);
    $needC = array_slice(array_values(array_filter($cids, fn($c) => !isset($info['c'][$c]))), 0, $maxC);
    if ($key !== '' && ($needV || $needC)) {
        try {
            $urls = [];
            foreach (array_chunk($needV, 50) as $i => $c) $urls["v$i"] = yt_url('videos', ['part' => 'snippet', 'id' => implode(',', $c), 'maxResults' => 50], $key);
            foreach (array_chunk($needC, 50) as $i => $c) $urls["c$i"] = yt_url('channels', ['part' => 'snippet', 'id' => implode(',', $c), 'maxResults' => 50], $key);
            $res = http_get_multi($urls);
            foreach ($res as $k => $r) {
                if ($r['code'] !== 200) continue;
                $asked = $k[0] === 'v' ? array_chunk($needV, 50)[(int)substr($k, 1)] : array_chunk($needC, 50)[(int)substr($k, 1)];
                $found = [];
                foreach ($r['json']['items'] ?? [] as $it) {
                    $sn = $it['snippet'] ?? []; $found[$it['id']] = 1;
                    if ($k[0] === 'v') $info['v'][$it['id']] = ['cat' => YT_CATS[(string)($sn['categoryId'] ?? '')] ?? '', 'tags' => array_slice(array_map(fn($t) => str_clean((string)$t, 40), (array)($sn['tags'] ?? [])), 0, 6), 'd' => clean_desc((string)($sn['description'] ?? '')), 'at' => time()];
                    else $info['c'][$it['id']] = ['d' => clean_desc((string)($sn['description'] ?? '')), 'at' => time()];
                }
                foreach ($asked as $id) if (!isset($found[$id])) $info[$k[0]][$id] = ['gone' => 1, 'at' => time()]; // deleted or private: don't ask again
            }
        } catch (Throwable) {}
    }
    $n = count($info['v']) + count($info['c']);
    if ($prune) { $info['v'] = array_intersect_key($info['v'], array_flip($wv)); $info['c'] = array_intersect_key($info['c'], array_flip($wc)); }
    if ($needV || $needC || count($info['v']) + count($info['c']) !== $n) side_save(INFO_FILE, $info);
    return $info;
}

/** " · YouTube: Gaming · tags: a, b · about: …" for a prompt line, or '' */
function info_line(array $info, string $kind, string $id): string {
    $x = $info[$kind][$id] ?? null; if (!$x || !empty($x['gone'])) return '';
    $p = [];
    if (!empty($x['cat'])) $p[] = 'YouTube category: ' . $x['cat'];
    if (!empty($x['tags'])) $p[] = 'tags: ' . implode(', ', $x['tags']);
    if (($x['d'] ?? '') !== '') $p[] = 'about: ' . $x['d'];
    return $p ? ' · ' . implode(' · ', $p) : '';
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

// Channels carry the time they were added, so "quiet lately" can tell new channels from forgotten ones.
// Channels from before 0.11.0 (or from an import) get the time this first runs.
function stamp_channels(array $s): void {
    foreach ($s['channels'] as $c) if (empty($c['added'])) {
        mutate(function (array &$s) { foreach ($s['channels'] as &$c) if (empty($c['added'])) $c['added'] = time(); });
        return;
    }
}

// Older history entries only kept the channel's name and the day. Complete them once it can be told:
// the channel id from newer entries and the followed channels, and the start time from the session id,
// which has always begun with the start time in milliseconds (base 36, first 8 characters).
function sid_time(string $sid): int {
    if (!preg_match('/^[0-9a-z]{8}/', $sid)) return 0;
    $t = (int)(intval(base_convert(substr($sid, 0, 8), 36, 10)) / 1000);
    return $t > 1600000000 && $t < time() + 86400 ? $t : 0;
}
function backfill_history(array $s): void {
    $map = [];
    foreach ($s['channels'] as $c) if (($c['title'] ?? '') !== '') $map[mb_strtolower($c['title'])] = $c['id'];
    foreach ($s['history'] as $h) if (!empty($h['cid']) && ($h['channel'] ?? '') !== '') $map[mb_strtolower($h['channel'])] = $h['cid'];
    $todo = fn($h) => (empty($h['cid']) && isset($map[mb_strtolower($h['channel'] ?? '')])) || (empty($h['at']) && sid_time((string)($h['sid'] ?? '')));
    $hit = false; foreach ($s['history'] as $h) if ($todo($h)) { $hit = true; break; }
    if (!$hit) return;
    mutate(function (array &$s) use ($map) {
        foreach ($s['history'] as &$h) {
            if (empty($h['cid']) && isset($map[mb_strtolower($h['channel'] ?? '')])) $h['cid'] = $map[mb_strtolower($h['channel'])];
            if (empty($h['at']) && ($t = sid_time((string)($h['sid'] ?? '')))) $h['at'] = $t;
        }
    });
}

// Files and folders earlier versions shipped that are no longer used. The updater only adds and
// replaces files, so the version that retires something removes it once after it's installed.
const DAY_RE = '/^\d{4}-\d{2}-\d{2}$/';

const RETIRED = ['icons', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

function cleanup_retired(array $s): void {
    if (($s['update']['cleaned'] ?? '') === VERSION) return;
    foreach (RETIRED as $rel) {
        $p = __DIR__ . '/' . $rel;
        if (is_link($p)) continue;
        try { if (is_dir($p)) rrmdir($p); elseif (is_file($p)) @unlink($p); } catch (Throwable) {}
    }
    mutate(function (array &$s) { repair_once($s); $s['update']['cleaned'] = VERSION; });
}

// History entries from before 0.15.3 name their micro-genres only by label. Work out the ids once: a label that was renamed later
// is followed through the recorded renames to the genre it is now; merged genres keep their label on the archived genre.
function history_ids(array &$T): void {
    $byLabel = [];
    foreach ($T['genres'] as $id => $g) if (($g['status'] ?? '') === 'archived') $byLabel[$g['label']] = $id;
    foreach ($T['genres'] as $id => $g) if (($g['status'] ?? '') !== 'archived') $byLabel[$g['label']] = $id; // a live genre wins a shared name
    $next = []; // old name → newer name
    foreach ($T['log'] as $l) foreach ($l['renamed'] ?? [] as $r) { $p = explode(' → ', (string)$r, 2); if (count($p) === 2 && $p[0] !== '' && $p[1] !== '') $next[$p[0]] = $p[1]; }
    $find = function (string $label) use ($byLabel, $next): string { for ($i = 0; $i < 20 && !isset($byLabel[$label]) && isset($next[$label]); $i++) $label = $next[$label]; return $byLabel[$label] ?? ''; };
    $themeId = []; foreach ($T['themes'] as $id => $t) $themeId[$t['label']] = $id;
    foreach ($T['log'] as &$l) {
        foreach ($l['moved'] ?? [] as &$m) foreach (['from' => 'fg', 'to' => 'tg'] as $k => $ik) if (!isset($m[$ik])) $m[$ik] = array_values(array_filter(array_map($find, array_filter(explode(' + ', (string)($m[$k] ?? ''))))));
        unset($m);
        if (isset($l['ids'])) continue;
        $ids = [];
        foreach (['new', 'seeds', 'promoted'] as $k) $ids[$k] = array_map(fn($x) => $find((string)$x), $l[$k] ?? []);
        $ids['renamed'] = array_map(fn($r) => $find(explode(' → ', (string)$r, 2)[1] ?? ''), $l['renamed'] ?? []);
        $ids['merged'] = array_map(fn($r) => array_map($find, array_pad(explode(' → ', (string)$r, 2), 2, '')), $l['merged'] ?? []);
        $ids['themes'] = array_map(fn($t) => $themeId[$t] ?? '', $l['themes'] ?? []);
        $l['ids'] = $ids;
    }
    unset($l);
}

// One-time data repairs, run with the cleanup above once per version (each repair checks itself, so running it again changes nothing)
function repair_once(array &$s): void {
    unset($s['taste']['snaps']); // the timeline replays strength from the history now
    $T = &$s['taste']; $seen = []; // one micro-genre per channel: until a re-sort decides, the first one counts
    foreach ($T['genres'] as $id => &$g) { if ($g['status'] === 'archived') continue; foreach ($g['ch'] as $cid => $_) { if (isset($seen[$cid])) unset($g['ch'][$cid]); else $seen[$cid] = $id; } }
    unset($g);
    foreach ($T['videos'] as $vid => &$v) {
        $real = array_values(array_filter($v['g'] ?? [], fn($id) => empty($T['genres'][$id]['seed']))); if (count($real) < 2) continue;
        $drop = array_slice($real, 1); $v['g'] = array_values(array_diff($v['g'], $drop)); if (isset($v['loose'])) $v['loose'] = array_values(array_diff($v['loose'], $drop));
        foreach ($drop as $id) if (isset($T['genres'][$id])) { $T['genres'][$id]['vids'] = array_values(array_diff($T['genres'][$id]['vids'], [$vid])); $T['genres'][$id]['loose'] = array_values(array_diff($T['genres'][$id]['loose'] ?? [], [$vid])); }
    }
    unset($v, $T);
    history_ids($s['taste']);
    unset($s['learn'], $s['learnLog']); // the Learn list was removed in 0.8
    // Sessions that ran past midnight used to stay whole on their first day, while the day totals moved on.
    // Move the part after midnight to a new entry for the next day: what the first day has too much and the next day too little.
    try { $tz = new DateTimeZone(($s['settings']['timezone'] ?? '') ?: date_default_timezone_get()); } catch (Throwable) { $tz = new DateTimeZone('UTC'); }
    $sum = [];
    foreach ($s['history'] as $h) $sum[$h['date'] ?? ''] = ($sum[$h['date'] ?? ''] ?? 0) + (int)($h['secs'] ?? 0);
    $out = [];
    foreach ($s['history'] as $h) {
        $d = $h['date'] ?? ''; $at = (int)($h['at'] ?? 0);
        if ($at && preg_match(DAY_RE, $d)) {
            $mid = (new DateTimeImmutable($d . ' 00:00', $tz))->modify('+1 day'); $next = $mid->format('Y-m-d'); $m = $mid->getTimestamp();
            $after = $at + (int)$h['secs'] - $m;
            $over = $sum[$d] - (int)($s['days'][$d]['w'] ?? 0); $under = (int)($s['days'][$next]['w'] ?? 0) - ($sum[$next] ?? 0);
            if ($at < $m && $after > 0 && $over > 0 && $under > 0) {
                $move = min((int)$h['secs'] - 1, $over, $under); // the day totals say how much ran past midnight; pauses make the clock alone unreliable
                $out[] = ['date' => $next, 'at' => $m, 'secs' => $move] + $h; // newer first, like the rest of the history
                $h['secs'] -= $move; $sum[$d] -= $move; $sum[$next] = ($sum[$next] ?? 0) + $move;
            }
        }
        $out[] = $h;
    }
    $s['history'] = $out; history_overflow($s);
}

function rrmdir(string $d): void {
    if (!is_dir($d)) return;
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($d, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($it as $f) $f->isDir() ? @rmdir($f->getPathname()) : @unlink($f->getPathname());
    @rmdir($d);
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
        $out[] = ['name' => basename($f), 'version' => $m[1] ?? '?', 'at' => filemtime($f) ?: 0, 'size' => filesize($f) ?: 0];
    }
    usort($out, fn($a, $b) => $b['at'] <=> $a['at']);
    return $out;
}

function delete_backup(string $name): void {
    if (!in_array($name, array_column(list_backups(), 'name'), true)) throw new RuntimeException('Backup not found.');
    if (!@unlink(DATA_DIR . '/backups/' . $name)) throw new RuntimeException('Could not delete the backup.');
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
