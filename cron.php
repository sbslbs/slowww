<?php
declare(strict_types=1);
define('DL', 1);
require __DIR__ . '/lib.php';

// Run from the command line (php cron.php) or via URL: cron.php?key=YOUR_CRON_KEY (shown in Settings).
ini_set('display_errors', '0');
header('Content-Type: text/plain; charset=utf-8');
$s = load_state();
if (PHP_SAPI !== 'cli' && !hash_equals($s['auth']['cron'], (string)($_GET['key'] ?? ''))) { http_response_code(403); exit("Forbidden\n"); }
set_time_limit(300);
cleanup_retired($s);

$log = [];
try {
    if ($s['secrets']['yt'] !== '' && $s['channels'] && time() - (int)$s['feed']['at'] > 2 * 3600) {
        $feed = refresh_feed($s);
        mutate(function (array &$x) use ($feed) { apply_feed($x, $feed); });
        $log[] = 'feed: ' . count($feed['items']) . ' videos';
    } else $log[] = 'feed: skipped';
    $info = info_refresh(load_state()); // keep category, tags and descriptions for what matters (fills the gaps from earlier versions too)
    $log[] = 'info: ' . count($info['v']) . ' videos, ' . count($info['c']) . ' channels';
    lang_backfill();

    $s = load_state();
    if ($s['secrets']['yt'] !== '' && $s['secrets']['claude'] !== '' && time() - (int)$s['discover']['at'] > 7 * 86400) {
        $log[] = 'discover: ' . run_round(null, 'api') . ' picks';
    } else $log[] = 'discover: skipped';
} catch (Throwable $e) {
    $log[] = 'error: ' . $e->getMessage();
}
// automatic updates (opt-in): check GitHub once a day and install a newer release; a backup is made first
try {
    $s = load_state();
    if (!empty($s['settings']['autoUpdate']) && time() - (int)$s['update']['checkedAt'] > 20 * 3600) {
        $info = check_update($s);
        mutate(function (array &$x) use ($info) { $x['update']['checkedAt'] = time(); $x['update']['latest'] = $info; });
        if ($info['newer']) {
            $res = install_update(load_state());
            mutate(function (array &$x) use ($res) { $x['update']['log'][] = ['from' => $res['from'], 'to' => $res['to'], 'at' => time(), 'how' => 'auto']; $x['update']['log'] = array_slice($x['update']['log'], -20); $x['update']['checkedAt'] = 0; if (is_array($x['update']['latest'])) $x['update']['latest']['newer'] = false; });
            $log[] = 'update: installed v' . $res['to'];
        } else $log[] = 'update: up to date';
    }
} catch (Throwable $e) {
    $log[] = 'update error: ' . $e->getMessage();
}
echo date('c') . ' ' . implode(' | ', $log) . "\n";
