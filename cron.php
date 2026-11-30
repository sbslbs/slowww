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

$log = [];
try {
    if ($s['secrets']['yt'] !== '' && $s['channels'] && time() - (int)$s['feed']['at'] > 2 * 3600) {
        $feed = refresh_feed($s);
        mutate(function (array &$x) use ($feed) { $x['feed'] = $feed; });
        $log[] = 'feed: ' . count($feed['items']) . ' videos';
    } else $log[] = 'feed: skipped';

    $s = load_state();
    if ($s['secrets']['yt'] !== '' && $s['secrets']['claude'] !== '' && time() - (int)$s['discover']['at'] > 7 * 86400) {
        $log[] = 'discover: ' . run_round(null, 'api') . ' picks';
    } else $log[] = 'discover: skipped';
} catch (Throwable $e) {
    $log[] = 'error: ' . $e->getMessage();
}
echo date('c') . ' ' . implode(' | ', $log) . "\n";
