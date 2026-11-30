<?php
declare(strict_types=1);
define('DL', 1);
require __DIR__ . '/lib.php';

ini_set('display_errors', '0');
header('X-Frame-Options: DENY');
header('Referrer-Policy: strict-origin-when-cross-origin');

$s = load_state();
$err = '';
$setup = $s['auth']['hash'] === '';

if (isset($_GET['logout'])) {
    setcookie('dl_auth', '', ['expires' => 1, 'path' => '/', 'secure' => is_https(), 'httponly' => true, 'samesite' => 'Lax']);
    header('Location: ./'); exit;
}
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $pw = (string)($_POST['pw'] ?? '');
    if ($setup) {
        if (mb_strlen($pw) < 8) $err = 'Use at least 8 characters.';
        else {
            mutate(function (array &$s) use ($pw) { if ($s['auth']['hash'] !== '') return; $s['auth']['hash'] = password_hash($pw, PASSWORD_DEFAULT); issue_token($s); });
            header('Location: ./'); exit;
        }
    } elseif (password_verify($pw, $s['auth']['hash'])) {
        mutate(function (array &$s) { issue_token($s); });
        header('Location: ./'); exit;
    } else { sleep(2); $err = 'Wrong password.'; }
}
$in = !$setup && authed($s);
$v = fn($f) => $f . '?v=' . @filemtime(__DIR__ . '/' . $f);
?><!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="theme-color" content="#121314">
<meta name="description" content="A calmer video feed.">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="apple-mobile-web-app-title" content="slowww">
<title>slowww</title>
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Roboto+Flex:opsz,wdth,wght@8..144,25..151,100..1000&display=swap" rel="stylesheet">
<link rel="stylesheet" href="<?= $v('assets/app.css') ?>">
</head>
<body>
<?php if (!$in): ?>
<main class="login">
  <form method="post">
    <h1><span class="wm" aria-label="slowww"><i>s</i><i>l</i><i>o</i><i>w</i><i>w</i><i>w</i></span></h1>
    <p><?= $setup ? 'Choose a password for your page. You only need it once per device.' : 'A calmer video feed.' ?></p>
    <input type="password" name="pw" autocomplete="<?= $setup ? 'new-password' : 'current-password' ?>" placeholder="Password" required autofocus>
    <?php if ($err): ?><p class="err"><?= htmlspecialchars($err) ?></p><?php endif ?>
    <button class="primary"><?= $setup ? 'Set password' : 'Enter' ?></button>
  </form>
</main>
<?php else: ?>
<header><div class="wrap">
  <div class="top">
    <h1><span class="wm" aria-label="slowww"><i>s</i><i>l</i><i>o</i><i>w</i><i>w</i><i>w</i></span><small id="dateline"></small></h1>
    <div class="meter" aria-live="polite">
      <div class="read"><span><b id="mToday">0</b> of <span id="mBudget">60</span> min today</span><span id="mLearn"></span></div>
      <div class="scale"><i id="mBar"></i><u id="mLearnBar"></u></div>
    </div>
  </div>
  <nav id="nav">
    <a href="#feed"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1z"/></svg><span>Discover</span></a><a href="#list"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z"/></svg><span>My list</span></a><a href="#taste"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="9" r="4.5"/><circle cx="16.5" cy="8" r="2.8"/><circle cx="15" cy="16.5" r="3.8"/></svg><span>Taste</span></a><a href="#learn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5h5.5A3.5 3.5 0 0 1 12 9v11a2.5 2.5 0 0 0-2.5-2.5H3z"/><path d="M21 5.5h-5.5A3.5 3.5 0 0 0 12 9v11a2.5 2.5 0 0 1 2.5-2.5H21z"/></svg><span>Learn</span></a><a href="#stats"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V11M12 20V4.5M19 20v-6"/></svg><span>Stats</span></a><a href="#settings"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg><span>Settings</span></a>
  </nav>
</div></header>
<main class="wrap" id="main"><p class="lede">Loading…</p></main>
<div id="player" role="dialog" aria-label="Video player">
  <div id="budgetHit">You've reached today's budget.</div>
  <div class="ph"><div style="min-width:0"><h3 id="pTitle"></h3><p id="pInfo"></p></div><button id="pClose">Close</button></div>
  <div class="stage" id="stage"></div>
</div>
<dialog id="dlg"><div class="dlg" id="dlgBody"></div></dialog>
<div id="toast"></div>
<script src="<?= $v('assets/app.js') ?>"></script>
<?php endif ?>
</body>
</html>
