<?php
declare(strict_types=1);
define('DL', 1);
require __DIR__ . '/lib.php';

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$s = load_state();
if (!authed($s)) { http_response_code(401); echo '{"error":"Not logged in"}'; exit; }
cleanup_retired($s);
stamp_channels($s);
backfill_history($s);

if (($_GET['a'] ?? '') === 'export') {
    header('Content-Disposition: attachment; filename="slowww-backup-' . date('Y-m-d') . '.json"');
    echo json_encode(export_state($s), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($_SERVER['HTTP_X_DL'] ?? '') !== '1') { http_response_code(400); echo '{"error":"Bad request"}'; exit; }

$in = json_decode((string)file_get_contents('php://input'), true) ?: [];
set_time_limit(200);
ignore_user_abort(true);

$state = fn() => ['state' => client_state(load_state())];

try {
    $a = (string)($in['a'] ?? '');
    $out = match ($a) {
        'state' => $state(),

        'settings' => (function () use ($in, $state) {
            $spec = ['budget' => [5, 600], 'dayStart' => [0, 6], 'minDur' => [0, 60], 'maxAge' => [1, 365], 'feedSize' => [3, 50], 'discoverSize' => [4, 30]];
            mutate(function (array &$s) use ($in, $spec) {
                foreach ((array)($in['settings'] ?? []) as $k => $v) {
                    if (isset($spec[$k])) $s['settings'][$k] = max($spec[$k][0], min($spec[$k][1], (int)$v));
                    elseif ($k === 'hardStop') $s['settings'][$k] = (bool)$v;
                    elseif ($k === 'model' || $k === 'myChannel') $s['settings'][$k] = str_clean($v, 100);
                    elseif ($k === 'updateRepo') $s['settings'][$k] = str_clean($v, 150);
                    elseif ($k === 'timezone') { $tz = str_clean($v, 60); if ($tz === '' || in_array($tz, timezone_identifiers_list(), true)) $s['settings'][$k] = $tz; else throw new RuntimeException('Unknown timezone. Use a name like Europe/Paris or America/New_York.'); }
                    elseif ($k === 'interests') $s['settings'][$k] = str_clean($v, 3000);
                    elseif ($k === 'palette') { if (isset(PALETTES[$v])) $s['settings'][$k] = $v; }
                    elseif ($k === 'appearance') { if (in_array($v, ['auto', 'light', 'dark'], true)) $s['settings'][$k] = $v; }
                    elseif ($k === 'autoUpdate') $s['settings'][$k] = (bool)$v;
                }
            });
            return $state();
        })(),

        'secrets' => (function () use ($in, $state) {
            mutate(function (array &$s) use ($in) {
                foreach (['yt', 'claude', 'gh'] as $k) if (array_key_exists($k, $in)) $s['secrets'][$k] = str_clean($in[$k], 300);
            });
            return $state();
        })(),

        'langFill' => (function () use ($state) { lang_backfill(); return $state(); })(), // videos from before 0.15 get their language without waiting for a channel check

        // what they'd like from the next round: weights per micro-genre (more / normal / less, kept until changed) and a wish (used once)
        'genreWeight' => (function () use ($in, $state) {
            $id = (string)($in['id'] ?? ''); $w = max(-1, min(1, (int)($in['w'] ?? 0)));
            mutate(function (array &$s) use ($id, $w) { if (!isset($s['taste']['genres'][$id])) throw new RuntimeException('Unknown micro-genre.'); if ($w) $s['taste']['genres'][$id]['w'] = $w; else unset($s['taste']['genres'][$id]['w']); });
            return $state();
        })(),
        'wish' => (function () use ($in, $state) {
            $t = str_clean($in['text'] ?? '', 500);
            mutate(function (array &$s) use ($t) { $s['taste']['wish'] = $t; });
            return $state();
        })(),

        'refresh' => (function () use ($state) {
            $feed = refresh_feed(load_state());
            mutate(function (array &$s) use ($feed) { apply_feed($s, $feed); });
            info_refresh(load_state()); lang_backfill();
            $gone = count($feed['missing']); $other = $feed['fails'] - $gone;
            return $state() + ['msg' => 'Updated · ' . count($feed['items']) . ' videos'
                . ($gone ? ' · ' . $gone . ' channel' . ($gone === 1 ? '' : 's') . ' not found, see Manage channels' : '')
                . ($other > 0 ? ' · ' . $other . ' channel' . ($other === 1 ? '' : 's') . ' failed' : '')];
        })(),

        'channelAdd' => (function () use ($in, $state) {
            $s = load_state();
            $id = str_clean($in['id'] ?? '', 40);
            $c = (preg_match('/^UC[\w-]{22}$/', $id) && !empty($in['title'])) ? ['id' => $id, 'title' => str_clean($in['title'], 200)] : resolve_channel(str_clean($in['q'] ?? $id, 300), need_yt($s));
            if (!$c) throw new RuntimeException('Channel not found.');
            if (!empty($in['trial'])) $c['trial'] = time();
            mutate(function (array &$s) use ($c) {
                if (in_array($c['id'], array_column($s['channels'], 'id'), true)) return;
                $s['channels'][] = $c;
                usort($s['channels'], fn($x, $y) => strcasecmp($x['title'], $y['title']));
                unset($s['ignoredSubs'][$c['id']]);
            });
            return $state() + ['msg' => 'Added ' . $c['title']];
        })(),

        'channelRemove' => (function () use ($in, $state) {
            mutate(function (array &$s) use ($in) { $s['channels'] = array_values(array_filter($s['channels'], fn($c) => $c['id'] !== ($in['id'] ?? ''))); });
            return $state();
        })(),

        'channelKeep' => (function () use ($in, $state) {
            mutate(function (array &$s) use ($in) { foreach ($s['channels'] as &$c) if ($c['id'] === ($in['id'] ?? '')) { unset($c['trial']); $c['kept'] = time(); } });
            return $state();
        })(),

        'csv' => (function () use ($in, $state) {
            $n = mutate(function (array &$s) use ($in) {
                $n = 0; $have = array_flip(array_column($s['channels'], 'id'));
                foreach (preg_split('/\r?\n/', (string)($in['text'] ?? '')) as $line) {
                    if (!preg_match('/(UC[\w-]{22})/', $line, $m) || isset($have[$m[1]])) continue;
                    $cols = str_getcsv($line, ',', '"', '');
                    $s['channels'][] = ['id' => $m[1], 'title' => str_clean($cols[2] ?? $m[1], 200) ?: $m[1]];
                    $have[$m[1]] = 1; $n++;
                }
                usort($s['channels'], fn($x, $y) => strcasecmp($x['title'], $y['title']));
                return $n;
            });
            return $state() + ['msg' => "Imported $n channels"];
        })(),

        'subsCheck' => ['subs' => check_subs(load_state())],

        'subsIgnore' => (function () use ($in, $state) {
            mutate(function (array &$s) use ($in) { $s['ignoredSubs'][str_clean($in['id'] ?? '', 40)] = true; });
            return $state();
        })(),

        'laterAdd' => (function () use ($in, $state) {
            $s = load_state();
            if (!empty($in['item'])) {
                $it = (array)$in['item'];
                $v = ['vid' => str_clean($it['vid'] ?? '', 11), 'title' => str_clean($it['title'] ?? '', 300), 'channel' => str_clean($it['channel'] ?? '', 200),
                      'channelId' => str_clean($it['channelId'] ?? '', 40), 'dur' => (int)($it['dur'] ?? 0), 'published' => str_clean($it['published'] ?? '', 40), 'why' => str_clean($it['why'] ?? '', 300)];
                if (($g = str_clean($it['g'] ?? '', 60)) !== '') $v['g'] = $g; // the micro-genre it was found for, so it keeps its color after Discover moves on
            } else {
                $p = parse_video((string)($in['url'] ?? ''));
                if (!$p) throw new RuntimeException("That doesn't look like a YouTube video link.");
                if ($p['short']) throw new RuntimeException("That's a Short. Not on this page.");
                $v = ['vid' => $p['vid'], 'title' => 'YouTube video', 'channel' => '', 'why' => str_clean($in['why'] ?? '', 300)];
                if ($s['secrets']['yt'] !== '') { $m = video_meta([$p['vid']], $s['secrets']['yt'])[$p['vid']] ?? null; if ($m) $v = $m + $v; }
                else {
                    $r = http_get_multi(['https://www.youtube.com/oembed?format=json&url=' . rawurlencode('https://www.youtube.com/watch?v=' . $p['vid'])])[0];
                    if (!empty($r['json']['title'])) { $v['title'] = str_clean($r['json']['title']); $v['channel'] = str_clean($r['json']['author_name'] ?? ''); }
                }
            }
            if (!preg_match('/^[\w-]{11}$/', $v['vid'])) throw new RuntimeException('Invalid video.');
            $v['added'] = time();
            mutate(function (array &$s) use ($v) {
                if (in_array($v['vid'], array_column($s['watchlist'], 'vid'), true)) return;
                array_unshift($s['watchlist'], $v);
            });
            return $state() + ['msg' => 'Saved for later'];
        })(),

        'laterRemove' => (function () use ($in, $state) {
            mutate(function (array &$s) use ($in) { $s['watchlist'] = array_values(array_filter($s['watchlist'], fn($v) => $v['vid'] !== ($in['vid'] ?? ''))); });
            return $state();
        })(),

        'dismiss' => (function () use ($in, $state) {
            mutate(function (array &$s) use ($in) { $s['dismissed'][str_clean($in['vid'] ?? '', 11)] = ['t' => str_clean($in['t'] ?? ''), 'c' => str_clean($in['c'] ?? '', 200), 'at' => time()]; });
            return $state();
        })(),

        'vote' => (function () use ($in, $state) {
            mutate(function (array &$s) use ($in) {
                $vid = str_clean($in['vid'] ?? '', 11); $v = (float)($in['v'] ?? 0);
                if ($v == 0) { unset($s['votes'][$vid]); $s['ratings'] = array_values(array_filter($s['ratings'], fn($r) => !($r['vid'] === $vid && in_array($r['kind'], ['love', 'up', 'mid', 'down'], true)))); return; }
                $v = $v > 1 ? 2 : ($v >= 1 ? 1 : ($v > 0 ? 0.5 : -1)); // 2 = really good, 0.5 = okay
                $s['votes'][$vid] = ['v' => $v, 't' => str_clean($in['t'] ?? ''), 'c' => str_clean($in['c'] ?? '', 200), 'cid' => str_clean($in['cid'] ?? '', 40), 'q' => str_clean($in['q'] ?? '', 120), 'at' => time()];
                rate_log($s, $vid, $v == 0.5 ? 'mid' : [2 => 'love', 1 => 'up', -1 => 'down'][(int)$v], str_clean($in['t'] ?? ''), str_clean($in['c'] ?? '', 200), 'player', max(0, min(86400, (int)($in['dur'] ?? 0))));
                if (count($s['votes']) > 1500) { uasort($s['votes'], fn($a, $b) => $b['at'] <=> $a['at']); $s['votes'] = array_slice($s['votes'], 0, 1200, true); }
            });
            return $state();
        })(),

        'watch' => (function () use ($in) {
            $d = (string)($in['d'] ?? ''); if (!preg_match(DAY_RE, $d)) $d = date('Y-m-d', time() - (int)(load_state()['settings']['dayStart'] ?? 0) * 3600);
            $secs = max(0, min(120, (int)($in['secs'] ?? 0)));
            mutate(function (array &$s) use ($in, $d, $secs) {
                $s['days'][$d] ??= ['w' => 0, 'l' => 0];
                $s['days'][$d]['w'] += $secs;
                $vid = str_clean($in['vid'] ?? '', 11);
                if (isset($in['pos'])) $s['pos'][$vid] = max(0, (int)$in['pos']);
                if ($vid !== '' && empty($s['watched'][$vid])) {
                    $old = $s['started'][$vid] ?? [];
                    $s['started'][$vid] = ['vid' => $vid, 'title' => str_clean($in['t'] ?? ($old['title'] ?? '')), 'channel' => str_clean($in['c'] ?? ($old['channel'] ?? ''), 200),
                        'channelId' => str_clean($in['cid'] ?? ($old['channelId'] ?? ''), 40), 'dur' => max((int)($in['dur'] ?? 0), (int)($old['dur'] ?? 0)), 'at' => time()];
                    if (($g = str_clean($in['g'] ?? ($old['g'] ?? ''), 60)) !== '') $s['started'][$vid]['g'] = $g;
                    if (count($s['started']) > 60) { uasort($s['started'], fn($a, $b) => $b['at'] <=> $a['at']); $s['started'] = array_slice($s['started'], 0, 50, true); }
                }
                $cid = str_clean($in['cid'] ?? '', 40);
                if ($cid !== '') { $s['chanSeen'][$cid] = time(); if (count($s['chanSeen']) > 600) { arsort($s['chanSeen']); $s['chanSeen'] = array_slice($s['chanSeen'], 0, 500, true); } }
                $sid = str_clean($in['sid'] ?? '', 40);
                $ic = isset($in['ix'], $in['iy']) && is_numeric($in['ix']) && is_numeric($in['iy']) ? ['ix' => round(max(-1, min(1, (float)$in['ix'])), 2), 'iy' => round(max(-1, min(1, (float)$in['iy'])), 2)] : [];
                // a session continues in its entry for the same day; after midnight it gets a new entry for the new day
                foreach (array_slice(array_keys($s['history']), 0, 30) as $i) if (($s['history'][$i]['sid'] ?? '') === $sid && ($s['history'][$i]['date'] ?? '') === $d) { $s['history'][$i]['secs'] += $secs; if ($ic) $s['history'][$i] = $ic + $s['history'][$i]; if (!empty($in['intent'])) $s['history'][$i]['intent'] = str_clean($in['intent'], 60); return; }
                array_unshift($s['history'], ['sid' => $sid, 'vid' => str_clean($in['vid'] ?? '', 11), 'title' => str_clean($in['t'] ?? ''), 'channel' => str_clean($in['c'] ?? '', 200), 'cid' => str_clean($in['cid'] ?? '', 40), 'date' => $d, 'at' => time(), 'secs' => $secs, 'intent' => str_clean($in['intent'] ?? '', 60)] + $ic + (($g = str_clean($in['g'] ?? '', 60)) !== '' ? ['g' => $g] : []));
                history_overflow($s); // no limit: older entries move to the archive
            });
            return ['ok' => 1];
        })(),

        'pos' => (function () use ($in) {
            mutate(function (array &$s) use ($in) {
                $vid = str_clean($in['vid'] ?? '', 11);
                if (!empty($in['done'])) { $s['watched'][$vid] = true; unset($s['pos'][$vid], $s['started'][$vid]); }
                else $s['pos'][$vid] = max(0, (int)($in['t'] ?? 0));
            });
            return ['ok' => 1];
        })(),

        'rate' => (function () use ($in, $state) {
            $kind = (string)($in['kind'] ?? '');
            if (!in_array($kind, ['hidden', 'seen', 'seen-love', 'seen-up', 'seen-mid', 'seen-down'], true)) throw new RuntimeException('Unknown rating.');
            mutate(function (array &$s) use ($in, $kind) {
                $vid = str_clean($in['vid'] ?? '', 11);
                $t = str_clean($in['t'] ?? ''); $c = str_clean($in['c'] ?? '', 200);
                if ($kind === 'hidden') $s['dismissed'][$vid] = ['t' => $t, 'c' => $c, 'at' => time()];
                else { $s['watched'][$vid] = true; unset($s['pos'][$vid], $s['started'][$vid]); }
                $sv = ['seen-love' => 2, 'seen-up' => 1, 'seen-mid' => 0.5, 'seen-down' => -1][$kind] ?? 0;
                if ($sv)
                    $s['votes'][$vid] = ['v' => $sv, 't' => $t, 'c' => $c, 'cid' => str_clean($in['cid'] ?? '', 40), 'q' => str_clean($in['q'] ?? '', 120), 'at' => time()];
                rate_log($s, $vid, $kind, $t, $c, (string)($in['src'] ?? ''));
            });
            return $state();
        })(),

        'unrate' => (function () use ($in, $state) {
            mutate(function (array &$s) use ($in) {
                $vid = str_clean($in['vid'] ?? '', 11);
                foreach ($s['ratings'] as $i => $r) {
                    if ($r['vid'] !== $vid) continue;
                    if ($r['kind'] === 'hidden') unset($s['dismissed'][$vid]);
                    if (str_starts_with($r['kind'], 'seen')) unset($s['watched'][$vid]);
                    if ($r['kind'] !== 'hidden' && $r['kind'] !== 'seen') unset($s['votes'][$vid]);
                    array_splice($s['ratings'], $i, 1);
                    return;
                }
            });
            return $state() + ['msg' => 'Undone'];
        })(),

        'seen' => (function () use ($in, $state) {
            mutate(function (array &$s) use ($in) { $vid = str_clean($in['vid'] ?? '', 11); $s['watched'][$vid] = true; unset($s['pos'][$vid], $s['started'][$vid]); });
            return $state() + ['msg' => 'Marked as seen'];
        })(),

        'startedRemove' => (function () use ($in, $state) {
            mutate(function (array &$s) use ($in) { $vid = str_clean($in['vid'] ?? '', 11); unset($s['pos'][$vid], $s['started'][$vid]); });
            return $state();
        })(),

        'historyArchive' => ['archive' => archive_load()],

        'tasteReplay' => ['snaps' => taste_replay(load_state())],

        'resortPrompt' => (function () {
            [$prompt, $refs] = build_resort_prompt(load_state());
            mutate(function (array &$x) use ($refs) { $x['taste']['resortRefs'] = $refs; });
            return ['prompt' => $prompt];
        })(),

        'resortRun', 'resortManual' => (function () use ($a, $in, $state) {
            $l = run_resort($a === 'resortRun' ? null : (string)($in['reply'] ?? ''));
            $n = count($l['moved']) + count($l['merged']) + count($l['new']) + count($l['renamed']);
            return $state() + ['msg' => $n ? 'Re-sorted: ' . $n . ' change' . ($n === 1 ? '' : 's') : 'Re-sorted: everything stays as it is'];
        })(),

        'prompt' => (function () use ($in) {
            if (isset($in['wish'])) { $w = str_clean($in['wish'], 500); mutate(function (array &$s) use ($w) { $s['taste']['wish'] = $w; }); } // the wish as it is in the dialog right now
            [$prompt, $refs] = build_prompt(load_state());
            mutate(function (array &$x) use ($refs) { $x['taste']['refs'] = $refs; });
            return ['prompt' => $prompt];
        })(),

        'discoverRun', 'discoverManual' => (function () use ($a, $in, $state) {
            if ($a === 'discoverRun' && isset($in['wish'])) { $w = str_clean($in['wish'], 500); mutate(function (array &$s) use ($w) { $s['taste']['wish'] = $w; }); }
            $n = run_round($a === 'discoverRun' ? null : (string)($in['reply'] ?? ''), $a === 'discoverRun' ? 'api' : 'manual');
            return $state() + ['msg' => "$n new picks"];
        })(),

        'backupDelete' => (function () use ($in, $state) {
            if (!empty($in['all'])) foreach (list_backups() as $b) delete_backup($b['name']); else delete_backup((string)($in['name'] ?? ''));
            return $state() + ['msg' => !empty($in['all']) ? 'All earlier versions deleted' : 'Deleted'];
        })(),

        'search' => ['items' => search_videos($s, (string)($in['q'] ?? ''))],

        'import' => (function () use ($in, $state) {
            $d = (array)($in['data'] ?? []);
            if (!$d) throw new RuntimeException('Not a valid backup file.');
            mutate(function (array &$s) use ($d) {
                foreach (['channels', 'ignoredSubs', 'watchlist', 'ratings', 'watched', 'pos', 'started', 'days', 'history', 'votes', 'feed', 'discover', 'persona', 'taste'] as $k) if (isset($d[$k]) && is_array($d[$k])) $s[$k] = $d[$k];
                if (isset($d['dismissed']) && is_array($d['dismissed'])) foreach ($d['dismissed'] as $vid => $x) $s['dismissed'][$vid] = is_array($x) ? $x : ['t' => '', 'c' => '', 'at' => 0];
                foreach (['budget', 'dayStart', 'hardStop', 'minDur', 'maxAge', 'feedSize', 'discoverSize', 'model', 'myChannel', 'interests', 'timezone'] as $k) if (isset($d['settings'][$k])) $s['settings'][$k] = $d['settings'][$k];
                foreach (['budget', 'hardStop', 'minDur', 'maxAge', 'feedSize'] as $k) if (isset($d[$k]) && !is_array($d[$k])) $s['settings'][$k] = $d[$k]; // v1 backups
                if (isset($d['feed']['at']) && $d['feed']['at'] > 2e10) $s['feed']['at'] = 0; // v1 stored ms
                if (isset($d['historyArchive']) && is_array($d['historyArchive'])) side_save(ARCHIVE_FILE, array_values($d['historyArchive']));
                history_overflow($s);
                history_ids($s['taste']); // a backup from before 0.15.3 gets the ids in its history too
            });
            return $state() + ['msg' => 'Backup restored'];
        })(),

        'updateCheck' => (function () use ($state) {
            $info = check_update(load_state());
            mutate(function (array &$s) use ($info) { $s['update']['checkedAt'] = time(); $s['update']['latest'] = $info; });
            return $state();
        })(),

        'updateInstall', 'updateRestore' => (function () use ($a, $in) {
            $res = $a === 'updateInstall' ? install_update(load_state()) : restore_backup((string)($in['name'] ?? ''));
            mutate(function (array &$s) use ($res, $a) {
                $s['update']['log'][] = ['from' => $res['from'], 'to' => $res['to'], 'at' => time(), 'how' => $a === 'updateInstall' ? 'update' : 'restore'];
                $s['update']['log'] = array_slice($s['update']['log'], -20);
                $s['update']['checkedAt'] = 0;
                if (is_array($s['update']['latest'])) $s['update']['latest']['newer'] = version_compare($s['update']['latest']['version'], $res['to'], '>');
            });
            return ['ok' => 1, 'msg' => ($a === 'updateInstall' ? 'Installed' : 'Restored') . ' v' . $res['to'] . '. Reloading…'];
        })(),

        default => throw new RuntimeException('Unknown action.'),
    };
    echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    http_response_code(400);
    echo json_encode(['error' => $e instanceof RuntimeException ? $e->getMessage() : 'Server error: ' . $e->getMessage()]);
}
