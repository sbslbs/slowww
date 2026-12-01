<?php
declare(strict_types=1);
define('DL', 1);
require __DIR__ . '/lib.php';

// Home-screen app manifest; the icons follow the chosen colorway.
$s = load_state();
$pid = isset(PALETTES[$s['settings']['palette'] ?? '']) ? $s['settings']['palette'] : 'ultramarine';
$v = fn($f) => $f . '?v=' . @filemtime(__DIR__ . '/' . $f);

header('Content-Type: application/manifest+json; charset=utf-8');
header('Cache-Control: no-cache');
echo json_encode([
    'name' => 'slowww',
    'short_name' => 'slowww',
    'description' => 'A calmer video feed.',
    'start_url' => './',
    'scope' => './',
    'display' => 'standalone',
    'background_color' => '#121314',
    'theme_color' => '#121314',
    'icons' => [
        ['src' => $v("assets/icons/$pid-192.png"), 'sizes' => '192x192', 'type' => 'image/png'],
        ['src' => $v("assets/icons/$pid-512.png"), 'sizes' => '512x512', 'type' => 'image/png'],
        ['src' => $v("assets/icons/$pid.svg"), 'sizes' => 'any', 'type' => 'image/svg+xml'],
    ],
], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
