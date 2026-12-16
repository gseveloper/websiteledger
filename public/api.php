<?php
declare(strict_types=1);

@ini_set('display_errors', '0');
error_reporting(0);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

const SITELEDGER_DATA_DIR = __DIR__ . '/siteledger-data';
const SITELEDGER_DB_FILE = SITELEDGER_DATA_DIR . '/siteledger-db.json';
const SITELEDGER_LOCK_FILE = SITELEDGER_DATA_DIR . '/.lock';
const SITELEDGER_SECRET_FILE = SITELEDGER_DATA_DIR . '/.secret';

function sl_json_out(int $status, $payload): void {
  http_response_code($status);
  if ($status === 204) {
    exit;
  }
  echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
  exit;
}

function sl_starts_with(string $haystack, string $needle): bool {
  return $needle === '' || substr($haystack, 0, strlen($needle)) === $needle;
}

function sl_now_iso(): string {
  return gmdate('Y-m-d\TH:i:s.000\Z');
}

function sl_make_id(string $prefix): string {
  try {
    $rand = bin2hex(random_bytes(6));
  } catch (Throwable $e) {
    $rand = substr(md5(uniqid('', true)), 0, 12);
  }
  return $prefix . '_' . base_convert((string)time(), 10, 36) . '_' . $rand;
}

function sl_clamp_str($value, int $maxLen): string {
  $s = trim((string)($value ?? ''));
  if ($maxLen <= 0) return '';
  if (function_exists('mb_substr')) {
    return mb_substr($s, 0, $maxLen, 'UTF-8');
  }
  return substr($s, 0, $maxLen);
}

function sl_clamp_num($value, float $min, float $max) {
  if (!is_numeric($value)) return $min;
  $n = (float)$value;
  if (!is_finite($n)) return $min;
  $clamped = min($max, max($min, $n));
  return floor($clamped) == $clamped ? (int)$clamped : $clamped;
}

function sl_sanitize_id_list($ids): array {
  if (!is_array($ids)) return [];
  $seen = [];
  $out = [];
  foreach ($ids as $x) {
    $id = (string)$x;
    if (preg_match('/^[a-zA-Z0-9_-]{1,128}$/', $id) && !isset($seen[$id])) {
      $seen[$id] = true;
      $out[] = $id;
      if (count($out) >= 50) break;
    }
  }
  return $out;
}

function sl_ensure_date_str($s): string {
  $str = trim((string)($s ?? ''));
  return preg_match('/^\d{4}-\d{2}-\d{2}$/', $str) ? $str : gmdate('Y-m-d');
}

function sl_normalize_email(string $email): string {
  $trimmed = strtolower(trim($email));
  if ($trimmed === 'gseveloper@gmail') return 'gseveloper@gmail.com';
  return $trimmed;
}

function sl_safe_http_url($raw, int $maxLen = 400): string {
  $s = sl_clamp_str($raw, $maxLen);
  if ($s === '') return '';
  if (preg_match('/^https?:\/\//i', $s)) return $s;
  if (preg_match('/^[a-z][a-z0-9+.-]*:/i', $s)) return '';
  return 'https://' . $s;
}

function sl_base64url_encode(string $data): string {
  return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function sl_base64url_decode(string $data): string {
  $pad = strlen($data) % 4;
  if ($pad > 0) {
    $data .= str_repeat('=', 4 - $pad);
  }
  $decoded = base64_decode(strtr($data, '-_', '+/'), true);
  return $decoded === false ? '' : $decoded;
}

function sl_ensure_data_dir(): void {
  if (!is_dir(SITELEDGER_DATA_DIR)) {
    @mkdir(SITELEDGER_DATA_DIR, 0750, true);
  }
  $ht = SITELEDGER_DATA_DIR . '/.htaccess';
  if (!file_exists($ht)) {
    @file_put_contents(
      $ht,
      "Order allow,deny\nDeny from all\n<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n"
    );
  }
  $idx = SITELEDGER_DATA_DIR . '/index.php';
  if (!file_exists($idx)) {
    @file_put_contents($idx, "<?php http_response_code(403); exit; ?>\n");
  }
}

function sl_session_secret(): string {
  $envSecret = trim((string)(getenv('SESSION_SECRET') ?: ''));
  if ($envSecret !== '') return $envSecret;
  sl_ensure_data_dir();
  if (file_exists(SITELEDGER_SECRET_FILE)) {
    $existing = trim((string)@file_get_contents(SITELEDGER_SECRET_FILE));
    if (strlen($existing) >= 32) return $existing;
  }
  try {
    $generated = bin2hex(random_bytes(32));
  } catch (Throwable $e) {
    $generated = hash('sha256', uniqid((string)mt_rand(), true) . __FILE__);
  }
  @file_put_contents(SITELEDGER_SECRET_FILE, $generated, LOCK_EX);
  @chmod(SITELEDGER_SECRET_FILE, 0600);
  return $generated;
}

function sl_default_khata(): array {
  $ts = sl_now_iso();
  return [
    'id' => 'default',
    'title' => 'Aoun & Sajjad — QashAds Partnership Khata',
    'currency' => 'PKR',
    'partnerAName' => 'Aoun',
    'partnerASharePct' => 50,
    'partnerBName' => 'Sajjad',
    'partnerBSharePct' => 50,
    'defaultExchangeRate' => 278,
    'updatedBy' => '',
    'createdAt' => $ts,
    'updatedAt' => $ts,
  ];
}

function sl_create_empty_db(): array {
  return [
    'users' => [],
    'websiteGroups' => [],
    'websites' => [],
    'credentials' => [],
    'khataSettings' => sl_default_khata(),
    'subPartners' => [],
    'incomes' => [],
    'expenses' => [],
    'withdrawals' => [],
    'tasks' => [],
    'timeLogs' => [],
  ];
}

function sl_hydrate_website(array $raw): array {
  $status = (string)($raw['status'] ?? 'active');
  if (!in_array($status, ['active', 'building', 'paused', 'sold'], true)) {
    $status = 'active';
  }
  $assigned = [];
  if (isset($raw['assignedUserIds']) && is_array($raw['assignedUserIds'])) {
    foreach ($raw['assignedUserIds'] as $id) {
      $s = trim((string)$id);
      if ($s !== '') $assigned[] = $s;
    }
  }
  $out = [
    'id' => (string)($raw['id'] ?? sl_make_id('site')),
    'name' => (string)($raw['name'] ?? ''),
    'domain' => (string)($raw['domain'] ?? ''),
    'groupId' => (string)($raw['groupId'] ?? ''),
    'category' => (string)($raw['category'] ?? 'Content / Niche'),
    'monetizationNetwork' => (string)($raw['monetizationNetwork'] ?? 'QashAds'),
    'status' => $status,
    'gscEmail' => (string)($raw['gscEmail'] ?? ''),
    'gscPropertyUrl' => (string)($raw['gscPropertyUrl'] ?? ''),
    'hostingProvider' => (string)($raw['hostingProvider'] ?? ''),
    'domainRegistrar' => (string)($raw['domainRegistrar'] ?? ''),
    'renewalDate' => (string)($raw['renewalDate'] ?? ''),
    'monthlyTargetPkr' => (float)($raw['monthlyTargetPkr'] ?? 0),
    'notes' => (string)($raw['notes'] ?? ''),
    'wpAdminUrl' => (string)($raw['wpAdminUrl'] ?? ''),
    'wpUsername' => (string)($raw['wpUsername'] ?? ''),
    'wpPassword' => (string)($raw['wpPassword'] ?? ''),
    'siteGmail' => (string)($raw['siteGmail'] ?? ($raw['gscEmail'] ?? '')),
    'siteGmailPassword' => (string)($raw['siteGmailPassword'] ?? ''),
    'adTrackingUrl' => (string)($raw['adTrackingUrl'] ?? ''),
    'ppiScript' => (string)($raw['ppiScript'] ?? ''),
    'ppiStatsUrl' => (string)($raw['ppiStatsUrl'] ?? ''),
    'assignedUserIds' => $assigned,
    'gscClicks28d' => (int)($raw['gscClicks28d'] ?? 0),
    'gscImpressions28d' => (int)($raw['gscImpressions28d'] ?? 0),
    'gscCtr28d' => (float)($raw['gscCtr28d'] ?? 0),
    'gscAvgPosition28d' => (float)($raw['gscAvgPosition28d'] ?? 0),
    'gscLastSyncedAt' => (string)($raw['gscLastSyncedAt'] ?? ''),
    'gscDailyMetrics' => isset($raw['gscDailyMetrics']) && is_array($raw['gscDailyMetrics']) ? array_values($raw['gscDailyMetrics']) : [],
    'gscTopQueries' => isset($raw['gscTopQueries']) && is_array($raw['gscTopQueries']) ? array_values($raw['gscTopQueries']) : [],
    'createdBy' => (string)($raw['createdBy'] ?? ''),
    'createdAt' => (string)($raw['createdAt'] ?? sl_now_iso()),
    'updatedAt' => (string)($raw['updatedAt'] ?? sl_now_iso()),
  ];
  if (isset($raw['ppiAnalytics']) && is_array($raw['ppiAnalytics'])) {
    $out['ppiAnalytics'] = $raw['ppiAnalytics'];
  }
  return $out;
}

function sl_load_db(): array {
  sl_ensure_data_dir();
  if (!file_exists(SITELEDGER_DB_FILE)) {
    $initial = sl_create_empty_db();
    sl_save_db($initial);
    return $initial;
  }
  $raw = @file_get_contents(SITELEDGER_DB_FILE);
  if ($raw === false || trim($raw) === '') {
    return sl_create_empty_db();
  }
  $parsed = json_decode($raw, true);
  if (!is_array($parsed)) {
    return sl_create_empty_db();
  }
  $websites = [];
  if (isset($parsed['websites']) && is_array($parsed['websites'])) {
    foreach ($parsed['websites'] as $w) {
      if (is_array($w)) $websites[] = sl_hydrate_website($w);
    }
  }
  return [
    'users' => isset($parsed['users']) && is_array($parsed['users']) ? array_values($parsed['users']) : [],
    'websiteGroups' => isset($parsed['websiteGroups']) && is_array($parsed['websiteGroups']) ? array_values($parsed['websiteGroups']) : [],
    'websites' => $websites,
    'credentials' => isset($parsed['credentials']) && is_array($parsed['credentials']) ? array_values($parsed['credentials']) : [],
    'khataSettings' => isset($parsed['khataSettings']) && is_array($parsed['khataSettings']) ? array_merge(sl_default_khata(), $parsed['khataSettings']) : sl_default_khata(),
    'subPartners' => isset($parsed['subPartners']) && is_array($parsed['subPartners']) ? array_values($parsed['subPartners']) : [],
    'incomes' => isset($parsed['incomes']) && is_array($parsed['incomes']) ? array_values($parsed['incomes']) : [],
    'expenses' => isset($parsed['expenses']) && is_array($parsed['expenses']) ? array_values($parsed['expenses']) : [],
    'withdrawals' => isset($parsed['withdrawals']) && is_array($parsed['withdrawals']) ? array_values($parsed['withdrawals']) : [],
    'tasks' => isset($parsed['tasks']) && is_array($parsed['tasks']) ? array_values($parsed['tasks']) : [],
    'timeLogs' => isset($parsed['timeLogs']) && is_array($parsed['timeLogs']) ? array_values($parsed['timeLogs']) : [],
  ];
}

function sl_save_db(array $data): void {
  sl_ensure_data_dir();
  $tmpFile = SITELEDGER_DB_FILE . '.tmp.' . getmypid();
  $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
  if ($json === false) {
    sl_json_out(500, ['error' => 'Failed to encode database JSON.']);
  }
  if (@file_put_contents($tmpFile, $json) === false) {
    sl_json_out(500, ['error' => 'Server folder is not writable. Check Hostinger file permissions on siteledger-data/.']);
  }
  @rename($tmpFile, SITELEDGER_DB_FILE);
  @chmod(SITELEDGER_DB_FILE, 0640);
}

function sl_with_lock(callable $fn) {
  sl_ensure_data_dir();
  $fp = @fopen(SITELEDGER_LOCK_FILE, 'c+');
  if ($fp) {
    @flock($fp, LOCK_EX);
  }
  try {
    $db = sl_load_db();
    $result = $fn($db);
    if ($fp) {
      @flock($fp, LOCK_UN);
      @fclose($fp);
    }
    return $result;
  } catch (Throwable $e) {
    if ($fp) {
      @flock($fp, LOCK_UN);
      @fclose($fp);
    }
    sl_json_out(500, ['error' => 'Server storage error.']);
  }
}

function sl_hash_password(string $plain): string {
  return password_hash($plain, PASSWORD_DEFAULT);
}

function sl_verify_password(string $plain, string $storedHash): bool {
  if ($storedHash === '') return false;
  if (sl_starts_with($storedHash, 'pbkdf2:')) {
    $parts = explode(':', $storedHash);
    if (count($parts) !== 3) return false;
    $salt = @hex2bin($parts[1]);
    $expected = strtolower($parts[2]);
    if ($salt === false || $expected === '') return false;
    $derived = hash_pbkdf2('sha256', $plain, $salt, 100000, 32, false);
    return hash_equals($expected, strtolower($derived));
  }
  return password_verify($plain, $storedHash);
}

function sl_sign_token(string $uid): string {
  $payload = [
    'uid' => $uid,
    'exp' => (time() + 7 * 24 * 60 * 60) * 1000,
  ];
  $encoded = sl_base64url_encode(json_encode($payload));
  $sig = sl_base64url_encode(hash_hmac('sha256', $encoded, sl_session_secret(), true));
  return $encoded . '.' . $sig;
}

function sl_verify_token(string $token): ?string {
  $parts = explode('.', $token);
  if (count($parts) !== 2) return null;
  [$encoded, $sig] = $parts;
  $expectedSig = sl_base64url_encode(hash_hmac('sha256', $encoded, sl_session_secret(), true));
  if (!hash_equals($expectedSig, $sig)) return null;
  $rawJson = sl_base64url_decode($encoded);
  $parsed = json_decode($rawJson, true);
  if (!is_array($parsed)) return null;
  $uid = (string)($parsed['uid'] ?? '');
  $exp = (float)($parsed['exp'] ?? 0);
  if ($uid === '' || $exp < (microtime(true) * 1000)) return null;
  return $uid;
}

function sl_public_user(array $u): array {
  return [
    'id' => (string)($u['id'] ?? $u['uid'] ?? ''),
    'uid' => (string)($u['uid'] ?? $u['id'] ?? ''),
    'email' => (string)($u['email'] ?? ''),
    'displayName' => (string)($u['displayName'] ?? ''),
    'role' => (string)($u['role'] ?? 'website_editor'),
    'assignedWebsiteIds' => isset($u['assignedWebsiteIds']) && is_array($u['assignedWebsiteIds']) ? array_values($u['assignedWebsiteIds']) : [],
    'status' => (string)($u['status'] ?? 'active'),
    'createdAt' => (string)($u['createdAt'] ?? ''),
    'updatedAt' => (string)($u['updatedAt'] ?? ''),
  ];
}

function sl_is_admin(array $u): bool {
  $r = (string)($u['role'] ?? '');
  return $r === 'super_admin' || $r === 'admin';
}

function sl_has_finance(array $u): bool {
  $r = (string)($u['role'] ?? '');
  return $r === 'super_admin' || $r === 'admin' || $r === 'finance_manager';
}

function sl_can_access_all_websites(array $u): bool {
  $r = (string)($u['role'] ?? '');
  return $r === 'super_admin' || $r === 'admin' || $r === 'finance_manager' || $r === 'editor';
}

function sl_can_access_website(array $u, string $websiteId): bool {
  if (sl_can_access_all_websites($u)) return true;
  return ($u['role'] ?? '') === 'website_editor' && in_array($websiteId, $u['assignedWebsiteIds'] ?? [], true);
}

function sl_can_edit_tasks_on_website(array $u, string $websiteId): bool {
  $r = (string)($u['role'] ?? '');
  if ($r === 'super_admin' || $r === 'admin' || $r === 'editor') return true;
  return $r === 'website_editor' && in_array($websiteId, $u['assignedWebsiteIds'] ?? [], true);
}

function sl_sanitize_website_for_user(array $site, array $user): array {
  if (sl_is_admin($user)) return $site;
  $site['wpUsername'] = '';
  $site['wpPassword'] = '';
  $site['siteGmailPassword'] = '';
  return $site;
}

function sl_sync_website_editor_assignments(array &$db, string $siteId, array $assignedUserIds): void {
  $assignedSet = array_flip($assignedUserIds);
  foreach ($db['users'] as &$u) {
    if (($u['role'] ?? '') !== 'website_editor') continue;
    $current = isset($u['assignedWebsiteIds']) && is_array($u['assignedWebsiteIds']) ? $u['assignedWebsiteIds'] : [];
    $hasSite = in_array($siteId, $current, true);
    $uid = (string)($u['uid'] ?? '');
    if (isset($assignedSet[$uid]) && !$hasSite) {
      $current[] = $siteId;
      $u['assignedWebsiteIds'] = array_values($current);
      $u['updatedAt'] = sl_now_iso();
    } elseif (!isset($assignedSet[$uid]) && $hasSite) {
      $u['assignedWebsiteIds'] = array_values(array_filter($current, function ($id) use ($siteId) {
        return $id !== $siteId;
      }));
      $u['updatedAt'] = sl_now_iso();
    }
  }
  unset($u);
}

function sl_admin_email(): string {
  $env = trim((string)(getenv('ADMIN_EMAIL') ?: ''));
  return sl_normalize_email($env !== '' ? $env : 'gseveloper@gmail.com');
}

function sl_env_admin_password(): string {
  return trim((string)(getenv('ADMIN_PASSWORD') ?: ''));
}

function sl_needs_admin_setup(array $db): bool {
  if (sl_env_admin_password() !== '') return false;
  foreach ($db['users'] as $u) {
    if (($u['role'] ?? '') === 'super_admin' && !empty($u['passwordHash'])) {
      return false;
    }
  }
  return true;
}

function sl_extract_bearer_token(): string {
  if (!empty($_SERVER['HTTP_X_SITELEDGER_TOKEN'])) {
    return trim((string)$_SERVER['HTTP_X_SITELEDGER_TOKEN']);
  }
  $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
  if ($auth === '' && function_exists('getallheaders')) {
    $headers = getallheaders();
    foreach ($headers as $k => $v) {
      $lk = strtolower((string)$k);
      if ($lk === 'x-siteledger-token' && trim((string)$v) !== '') {
        return trim((string)$v);
      }
      if ($lk === 'authorization' && trim((string)$v) !== '') {
        $auth = (string)$v;
      }
    }
  }
  if (preg_match('/^Bearer\s+(.+)$/i', trim((string)$auth), $m)) {
    return trim($m[1]);
  }
  return '';
}

function sl_require_auth(array $db): array {
  $token = sl_extract_bearer_token();
  if ($token === '') {
    sl_json_out(401, ['error' => 'Authentication required.']);
  }
  $uid = sl_verify_token($token);
  if ($uid === null) {
    sl_json_out(401, ['error' => 'Session expired. Please sign in again.']);
  }
  foreach ($db['users'] as $u) {
    if (($u['uid'] ?? '') === $uid) {
      if (($u['status'] ?? 'active') !== 'active') {
        sl_json_out(403, ['error' => 'Account is not active.']);
      }
      return $u;
    }
  }
  sl_json_out(403, ['error' => 'Account is not active.']);
  exit;
}

function sl_merge_local_import(array &$db, array $payload, string $actorUid): array {
  $importedCounts = ['groups' => 0, 'websites' => 0, 'incomes' => 0, 'expenses' => 0, 'withdrawals' => 0, 'tasks' => 0, 'timeLogs' => 0, 'users' => 0];
  $now = sl_now_iso();

  if (isset($payload['khataSettings']) && is_array($payload['khataSettings'])) {
    $ks = $payload['khataSettings'];
    $shareA = (int)sl_clamp_num($ks['partnerASharePct'] ?? 50, 0, 100);
    $db['khataSettings'] = [
      'id' => 'default',
      'title' => sl_clamp_str($ks['title'] ?? $db['khataSettings']['title'], 120),
      'currency' => sl_clamp_str($ks['currency'] ?? 'PKR', 10),
      'partnerAName' => sl_clamp_str($ks['partnerAName'] ?? 'Aoun', 60),
      'partnerASharePct' => $shareA,
      'partnerBName' => sl_clamp_str($ks['partnerBName'] ?? 'Sajjad', 60),
      'partnerBSharePct' => 100 - $shareA,
      'defaultExchangeRate' => sl_clamp_num($ks['defaultExchangeRate'] ?? 278, 1, 100000),
      'updatedBy' => $actorUid,
      'createdAt' => (string)($db['khataSettings']['createdAt'] ?? $now),
      'updatedAt' => $now,
    ];
  }

  $existingGroupIds = array_flip(array_map(function ($g) { return (string)($g['id'] ?? ''); }, $db['websiteGroups']));
  if (isset($payload['websiteGroups']) && is_array($payload['websiteGroups'])) {
    foreach (array_slice($payload['websiteGroups'], 0, 200) as $g) {
      if (!is_array($g)) continue;
      $gid = sl_clamp_str($g['id'] ?? '', 128);
      if ($gid === '' || isset($existingGroupIds[$gid])) continue;
      $db['websiteGroups'][] = [
        'id' => $gid,
        'name' => sl_clamp_str($g['name'] ?? 'Group', 80),
        'description' => sl_clamp_str($g['description'] ?? '', 300),
        'accentColor' => sl_clamp_str($g['accentColor'] ?? '#0f766e', 20),
        'ownerId' => $actorUid,
        'createdAt' => (string)($g['createdAt'] ?? $now),
        'updatedAt' => (string)($g['updatedAt'] ?? $now),
      ];
      $existingGroupIds[$gid] = true;
      $importedCounts['groups']++;
    }
  }

  $existingSiteIds = array_flip(array_map(function ($w) { return (string)($w['id'] ?? ''); }, $db['websites']));
  if (isset($payload['websites']) && is_array($payload['websites'])) {
    foreach (array_slice($payload['websites'], 0, 500) as $w) {
      if (!is_array($w)) continue;
      $wid = sl_clamp_str($w['id'] ?? '', 128);
      if ($wid === '' || isset($existingSiteIds[$wid])) continue;
      $hydrated = sl_hydrate_website($w);
      $hydrated['id'] = $wid;
      $hydrated['adTrackingUrl'] = sl_safe_http_url($hydrated['adTrackingUrl'], 400);
      $hydrated['wpAdminUrl'] = sl_safe_http_url($hydrated['wpAdminUrl'], 300);
      $hydrated['ppiStatsUrl'] = sl_safe_http_url($hydrated['ppiStatsUrl'], 500);
      $hydrated['ppiScript'] = sl_clamp_str($hydrated['ppiScript'], 8000);
      $db['websites'][] = $hydrated;
      $existingSiteIds[$wid] = true;
      $importedCounts['websites']++;
    }
  }

  $existingCredIds = array_flip(array_map(function ($c) { return (string)($c['id'] ?? ''); }, $db['credentials']));
  if (isset($payload['credentials']) && is_array($payload['credentials'])) {
    foreach (array_slice($payload['credentials'], 0, 1000) as $c) {
      if (!is_array($c)) continue;
      $cid = sl_clamp_str($c['id'] ?? '', 128);
      if ($cid === '' || isset($existingCredIds[$cid])) continue;
      $db['credentials'][] = [
        'id' => $cid,
        'websiteId' => sl_clamp_str($c['websiteId'] ?? '', 128),
        'label' => sl_clamp_str($c['label'] ?? '', 80),
        'loginUrl' => sl_safe_http_url($c['loginUrl'] ?? '', 300),
        'username' => sl_clamp_str($c['username'] ?? '', 180),
        'secretValue' => sl_clamp_str($c['secretValue'] ?? '', 300),
        'notes' => sl_clamp_str($c['notes'] ?? '', 500),
        'updatedBy' => $actorUid,
        'createdAt' => (string)($c['createdAt'] ?? $now),
        'updatedAt' => (string)($c['updatedAt'] ?? $now),
      ];
      $existingCredIds[$cid] = true;
    }
  }

  $existingSpIds = array_flip(array_map(function ($p) { return (string)($p['id'] ?? ''); }, $db['subPartners']));
  if (isset($payload['subPartners']) && is_array($payload['subPartners'])) {
    foreach (array_slice($payload['subPartners'], 0, 200) as $p) {
      if (!is_array($p)) continue;
      $pid = sl_clamp_str($p['id'] ?? '', 128);
      if ($pid === '' || isset($existingSpIds[$pid])) continue;
      $db['subPartners'][] = [
        'id' => $pid,
        'name' => sl_clamp_str($p['name'] ?? '', 80),
        'email' => sl_normalize_email(sl_clamp_str($p['email'] ?? '', 254)),
        'sharePct' => sl_clamp_num($p['sharePct'] ?? 10, 1, 95),
        'scope' => ($p['scope'] ?? '') === 'all_websites' ? 'all_websites' : 'specific_websites',
        'websiteIds' => sl_sanitize_id_list($p['websiteIds'] ?? []),
        'basis' => ($p['basis'] ?? '') === 'gross_revenue' ? 'gross_revenue' : 'net_profit',
        'status' => ($p['status'] ?? '') === 'paused' ? 'paused' : 'active',
        'notes' => sl_clamp_str($p['notes'] ?? '', 500),
        'createdBy' => $actorUid,
        'createdAt' => (string)($p['createdAt'] ?? $now),
        'updatedAt' => (string)($p['updatedAt'] ?? $now),
      ];
      $existingSpIds[$pid] = true;
    }
  }

  $existingIncIds = array_flip(array_map(function ($i) { return (string)($i['id'] ?? ''); }, $db['incomes']));
  if (isset($payload['incomes']) && is_array($payload['incomes'])) {
    foreach (array_slice($payload['incomes'], 0, 2000) as $i) {
      if (!is_array($i)) continue;
      $iid = sl_clamp_str($i['id'] ?? '', 128);
      if ($iid === '' || isset($existingIncIds[$iid])) continue;
      $date = sl_ensure_date_str($i['date'] ?? '');
      $db['incomes'][] = [
        'id' => $iid,
        'date' => $date,
        'monthKey' => substr($date, 0, 7),
        'websiteId' => sl_clamp_str($i['websiteId'] ?? '', 128),
        'websiteName' => sl_clamp_str($i['websiteName'] ?? 'General / QashAds Pool', 100),
        'source' => sl_clamp_str($i['source'] ?? 'QashAds', 60),
        'amountUsd' => sl_clamp_num($i['amountUsd'] ?? 0, 0, 10000000),
        'exchangeRate' => sl_clamp_num($i['exchangeRate'] ?? 278, 1, 100000),
        'deductionPkr' => sl_clamp_num($i['deductionPkr'] ?? 0, 0, 1000000000),
        'netAmountPkr' => sl_clamp_num($i['netAmountPkr'] ?? 0, 0, 10000000000),
        'notes' => sl_clamp_str($i['notes'] ?? '', 500),
        'recordedBy' => $actorUid,
        'createdAt' => (string)($i['createdAt'] ?? $now),
        'updatedAt' => (string)($i['updatedAt'] ?? $now),
      ];
      $existingIncIds[$iid] = true;
      $importedCounts['incomes']++;
    }
  }

  $existingExpIds = array_flip(array_map(function ($e) { return (string)($e['id'] ?? ''); }, $db['expenses']));
  if (isset($payload['expenses']) && is_array($payload['expenses'])) {
    foreach (array_slice($payload['expenses'], 0, 2000) as $e) {
      if (!is_array($e)) continue;
      $eid = sl_clamp_str($e['id'] ?? '', 128);
      if ($eid === '' || isset($existingExpIds[$eid])) continue;
      $date = sl_ensure_date_str($e['date'] ?? '');
      $db['expenses'][] = [
        'id' => $eid,
        'date' => $date,
        'monthKey' => substr($date, 0, 7),
        'websiteId' => sl_clamp_str($e['websiteId'] ?? '', 128),
        'websiteName' => sl_clamp_str($e['websiteName'] ?? 'Shared Operations', 100),
        'category' => sl_clamp_str($e['category'] ?? 'Other', 60),
        'description' => sl_clamp_str($e['description'] ?? '', 240),
        'amountPkr' => sl_clamp_num($e['amountPkr'] ?? 0, 0, 10000000000),
        'paidBy' => sl_clamp_str($e['paidBy'] ?? 'shared_pool', 128),
        'notes' => sl_clamp_str($e['notes'] ?? '', 500),
        'recordedBy' => $actorUid,
        'createdAt' => (string)($e['createdAt'] ?? $now),
        'updatedAt' => (string)($e['updatedAt'] ?? $now),
      ];
      $existingExpIds[$eid] = true;
      $importedCounts['expenses']++;
    }
  }

  $existingWdrIds = array_flip(array_map(function ($w) { return (string)($w['id'] ?? ''); }, $db['withdrawals']));
  if (isset($payload['withdrawals']) && is_array($payload['withdrawals'])) {
    foreach (array_slice($payload['withdrawals'], 0, 2000) as $w) {
      if (!is_array($w)) continue;
      $wid = sl_clamp_str($w['id'] ?? '', 128);
      if ($wid === '' || isset($existingWdrIds[$wid])) continue;
      $date = sl_ensure_date_str($w['date'] ?? '');
      $db['withdrawals'][] = [
        'id' => $wid,
        'date' => $date,
        'monthKey' => substr($date, 0, 7),
        'partner' => sl_clamp_str($w['partner'] ?? 'partner_a', 128),
        'amountPkr' => sl_clamp_num($w['amountPkr'] ?? 0, 0, 10000000000),
        'method' => sl_clamp_str($w['method'] ?? 'Bank Transfer', 60),
        'notes' => sl_clamp_str($w['notes'] ?? '', 500),
        'recordedBy' => $actorUid,
        'createdAt' => (string)($w['createdAt'] ?? $now),
        'updatedAt' => (string)($w['updatedAt'] ?? $now),
      ];
      $existingWdrIds[$wid] = true;
      $importedCounts['withdrawals']++;
    }
  }

  $existingTaskIds = array_flip(array_map(function ($t) { return (string)($t['id'] ?? ''); }, $db['tasks']));
  if (isset($payload['tasks']) && is_array($payload['tasks'])) {
    foreach (array_slice($payload['tasks'], 0, 3000) as $t) {
      if (!is_array($t)) continue;
      $tid = sl_clamp_str($t['id'] ?? '', 128);
      if ($tid === '' || isset($existingTaskIds[$tid])) continue;
      $db['tasks'][] = [
        'id' => $tid,
        'websiteId' => sl_clamp_str($t['websiteId'] ?? '', 128),
        'websiteName' => sl_clamp_str($t['websiteName'] ?? '', 100),
        'title' => sl_clamp_str($t['title'] ?? '', 160),
        'description' => sl_clamp_str($t['description'] ?? '', 1500),
        'category' => sl_clamp_str($t['category'] ?? 'SEO', 40),
        'priority' => in_array($t['priority'] ?? '', ['low', 'medium', 'high', 'urgent'], true) ? $t['priority'] : 'medium',
        'status' => in_array($t['status'] ?? '', ['todo', 'in_progress', 'review', 'done'], true) ? $t['status'] : 'todo',
        'assigneeUid' => sl_clamp_str($t['assigneeUid'] ?? '', 128),
        'assigneeName' => sl_clamp_str($t['assigneeName'] ?? 'Unassigned', 100),
        'dueDate' => preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($t['dueDate'] ?? '')) ? (string)$t['dueDate'] : '',
        'estimatedMinutes' => sl_clamp_num($t['estimatedMinutes'] ?? 0, 0, 100000),
        'loggedMinutes' => sl_clamp_num($t['loggedMinutes'] ?? 0, 0, 1000000),
        'createdBy' => $actorUid,
        'createdAt' => (string)($t['createdAt'] ?? $now),
        'updatedAt' => (string)($t['updatedAt'] ?? $now),
      ];
      $existingTaskIds[$tid] = true;
      $importedCounts['tasks']++;
    }
  }

  $existingLogIds = array_flip(array_map(function ($l) { return (string)($l['id'] ?? ''); }, $db['timeLogs']));
  if (isset($payload['timeLogs']) && is_array($payload['timeLogs'])) {
    foreach (array_slice($payload['timeLogs'], 0, 5000) as $l) {
      if (!is_array($l)) continue;
      $lid = sl_clamp_str($l['id'] ?? '', 128);
      if ($lid === '' || isset($existingLogIds[$lid])) continue;
      $db['timeLogs'][] = [
        'id' => $lid,
        'websiteId' => sl_clamp_str($l['websiteId'] ?? '', 128),
        'websiteName' => sl_clamp_str($l['websiteName'] ?? '', 100),
        'taskId' => sl_clamp_str($l['taskId'] ?? '', 128),
        'taskTitle' => sl_clamp_str($l['taskTitle'] ?? '', 160),
        'userId' => sl_clamp_str($l['userId'] ?? $actorUid, 128),
        'userName' => sl_clamp_str($l['userName'] ?? 'Team Member', 100),
        'workDate' => sl_ensure_date_str($l['workDate'] ?? ''),
        'durationMinutes' => sl_clamp_num($l['durationMinutes'] ?? 1, 1, 1440),
        'workCategory' => sl_clamp_str($l['workCategory'] ?? 'General Work', 60),
        'workSummary' => sl_clamp_str($l['workSummary'] ?? '', 1000),
        'startedAt' => sl_clamp_str($l['startedAt'] ?? '', 40),
        'endedAt' => sl_clamp_str($l['endedAt'] ?? '', 40),
        'createdAt' => (string)($l['createdAt'] ?? $now),
        'updatedAt' => (string)($l['updatedAt'] ?? $now),
      ];
      $existingLogIds[$lid] = true;
      $importedCounts['timeLogs']++;
    }
  }

  $existingEmails = array_flip(array_map(function ($u) { return strtolower((string)($u['email'] ?? '')); }, $db['users']));
  if (isset($payload['users']) && is_array($payload['users'])) {
    foreach (array_slice($payload['users'], 0, 100) as $u) {
      if (!is_array($u)) continue;
      $email = sl_normalize_email(sl_clamp_str($u['email'] ?? '', 254));
      $role = (string)($u['role'] ?? 'website_editor');
      if ($email === '' || isset($existingEmails[$email]) || $role === 'super_admin') continue;
      if (!in_array($role, ['admin', 'finance_manager', 'editor', 'website_editor'], true)) continue;
      $uid = sl_clamp_str($u['uid'] ?? sl_make_id('usr'), 128);
      $hash = (string)($u['passwordHash'] ?? '');
      if ($hash === '') continue;
      $db['users'][] = [
        'id' => $uid,
        'uid' => $uid,
        'email' => $email,
        'displayName' => sl_clamp_str($u['displayName'] ?? $email, 100),
        'role' => $role,
        'assignedWebsiteIds' => $role === 'website_editor' ? sl_sanitize_id_list($u['assignedWebsiteIds'] ?? []) : [],
        'status' => ($u['status'] ?? 'active') === 'suspended' ? 'suspended' : 'active',
        'passwordHash' => $hash,
        'createdAt' => (string)($u['createdAt'] ?? $now),
        'updatedAt' => (string)($u['updatedAt'] ?? $now),
      ];
      $existingEmails[$email] = true;
      $importedCounts['users']++;
    }
  }

  return $importedCounts;
}

// ---------------------------------------------------------------------------
// Route Parsing & Request Body
// ---------------------------------------------------------------------------
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$route = '';
if (isset($_GET['route']) && is_string($_GET['route'])) {
  $route = $_GET['route'];
} else {
  $uriPath = (string)parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
  if (sl_starts_with($uriPath, '/api.php')) {
    $uriPath = substr($uriPath, strlen('/api.php'));
  }
  $route = $uriPath;
}
$route = '/' . ltrim($route, '/');
if ($route !== '/' && substr($route, -1) === '/') {
  $route = rtrim($route, '/');
}

$rawBody = file_get_contents('php://input');
$body = [];
if (is_string($rawBody) && trim($rawBody) !== '') {
  $decodedBody = json_decode($rawBody, true);
  if (is_array($decodedBody)) {
    $body = $decodedBody;
  }
}

// ---------------------------------------------------------------------------
// Public Track Beacon (CORS enabled for external WordPress sites)
// ---------------------------------------------------------------------------
if ($route === '/api/track/ppi' && $method === 'OPTIONS') {
  header('Access-Control-Allow-Origin: *');
  header('Access-Control-Allow-Methods: POST, OPTIONS');
  header('Access-Control-Allow-Headers: Content-Type');
  sl_json_out(204, null);
}

if ($route === '/api/track/ppi' && $method === 'POST') {
  header('Access-Control-Allow-Origin: *');
  $siteId = sl_clamp_str($body['siteId'] ?? '', 128);
  $event = sl_clamp_str($body['event'] ?? '', 20);
  if ($siteId === '' || !in_array($event, ['impression', 'click', 'conversion'], true)) {
    sl_json_out(400, ['ok' => false]);
  }
  $ua = strtolower((string)($_SERVER['HTTP_USER_AGENT'] ?? ''));
  $osHint = strtolower(sl_clamp_str($body['os'] ?? '', 20));
  $isMac = $osHint === 'mac' || ($osHint === '' && (strpos($ua, 'macintosh') !== false || strpos($ua, 'mac os') !== false));
  $isWin = $osHint === 'windows' || ($osHint === '' && strpos($ua, 'windows') !== false);
  $rawCountry = strtoupper(sl_clamp_str($_SERVER['HTTP_CF_IPCOUNTRY'] ?? $_SERVER['HTTP_X_VERCEL_IP_COUNTRY'] ?? ($body['country'] ?? ''), 6));
  $countryCode = preg_match('/^[A-Z]{2}$/', $rawCountry) ? $rawCountry : '';

  $res = sl_with_lock(function (&$db) use ($siteId, $event, $isMac, $isWin, $countryCode) {
    $foundIdx = -1;
    foreach ($db['websites'] as $idx => $w) {
      if (($w['id'] ?? '') === $siteId) {
        $foundIdx = $idx;
        break;
      }
    }
    if ($foundIdx < 0) return ['status' => 404, 'body' => ['ok' => false]];

    $today = gmdate('Y-m-d');
    if (!isset($db['websites'][$foundIdx]['ppiAnalytics']) || !is_array($db['websites'][$foundIdx]['ppiAnalytics'])) {
      $db['websites'][$foundIdx]['ppiAnalytics'] = [
        'publisherTag' => '',
        'publisherId' => substr($siteId, -8),
        'lastSyncedAt' => sl_now_iso(),
        'windowsClicks' => 0,
        'macClicks' => 0,
        'lifetimeImpressions' => 0,
        'lifetimeConversions' => 0,
        'dailyRows' => [],
        'topCountries' => [],
      ];
    }
    $stats =& $db['websites'][$foundIdx]['ppiAnalytics'];
    $dayIdx = -1;
    foreach ($stats['dailyRows'] as $idx => $r) {
      if (($r['date'] ?? '') === $today) {
        $dayIdx = $idx;
        break;
      }
    }
    if ($dayIdx < 0) {
      array_unshift($stats['dailyRows'], [
        'date' => $today,
        'impressions' => 0,
        'uniqueWins' => 0,
        'validWindows' => 0,
        'validMac' => 0,
        'conversions' => 0,
      ]);
      $stats['dailyRows'] = array_slice($stats['dailyRows'], 0, 90);
      $dayIdx = 0;
    }

    if ($event === 'impression') {
      $stats['dailyRows'][$dayIdx]['impressions']++;
      $stats['lifetimeImpressions']++;
    } elseif ($event === 'click') {
      if ($isMac) {
        $stats['dailyRows'][$dayIdx]['validMac']++;
        $stats['macClicks']++;
      } elseif ($isWin) {
        $stats['dailyRows'][$dayIdx]['validWindows']++;
        $stats['dailyRows'][$dayIdx]['uniqueWins']++;
        $stats['windowsClicks']++;
      } else {
        $stats['dailyRows'][$dayIdx]['uniqueWins']++;
      }
      if ($countryCode !== '') {
        $cIdx = -1;
        foreach ($stats['topCountries'] as $idx => $c) {
          if (($c['code'] ?? '') === $countryCode) {
            $cIdx = $idx;
            break;
          }
        }
        if ($cIdx < 0) {
          $stats['topCountries'][] = ['code' => $countryCode, 'name' => $countryCode, 'clicks' => 0, 'sharePct' => 0];
          $cIdx = count($stats['topCountries']) - 1;
        }
        $stats['topCountries'][$cIdx]['clicks']++;
        $totalClicks = 0;
        foreach ($stats['topCountries'] as $c) $totalClicks += (int)($c['clicks'] ?? 0);
        foreach ($stats['topCountries'] as &$c) {
          $c['sharePct'] = $totalClicks > 0 ? round(((int)$c['clicks'] / $totalClicks) * 100, 1) : 0;
        }
        unset($c);
        usort($stats['topCountries'], function ($a, $b) {
          return (int)($b['clicks'] ?? 0) <=> (int)($a['clicks'] ?? 0);
        });
        $stats['topCountries'] = array_slice($stats['topCountries'], 0, 20);
      }
    } elseif ($event === 'conversion') {
      $stats['dailyRows'][$dayIdx]['conversions']++;
      $stats['lifetimeConversions']++;
    }
    $stats['lastSyncedAt'] = sl_now_iso();
    sl_save_db($db);
    return ['status' => 200, 'body' => ['ok' => true]];
  });

  sl_json_out($res['status'], $res['body']);
}

// ---------------------------------------------------------------------------
// Auth Routes
// ---------------------------------------------------------------------------
if ($route === '/api/auth/status' && $method === 'GET') {
  $db = sl_load_db();
  sl_json_out(200, [
    'needsSetup' => sl_needs_admin_setup($db),
    'adminEmail' => sl_admin_email(),
    'backend' => 'php',
  ]);
}

if ($route === '/api/auth/setup-admin' && $method === 'POST') {
  $email = sl_normalize_email(sl_clamp_str($body['email'] ?? sl_admin_email(), 254));
  $displayName = sl_clamp_str($body['displayName'] ?? 'Super Admin', 100);
  $password = (string)($body['password'] ?? '');
  if ($email === '' || strpos($email, '@') === false) {
    sl_json_out(400, ['error' => 'Please enter a valid admin email.']);
  }
  if (strlen($password) < 6) {
    sl_json_out(400, ['error' => 'Password must be at least 6 characters.']);
  }

  $res = sl_with_lock(function (&$db) use ($email, $displayName, $password, $body) {
    if (!sl_needs_admin_setup($db)) {
      return ['status' => 403, 'body' => ['error' => 'Super Admin password is already configured. Please sign in.']];
    }
    $now = sl_now_iso();
    $uid = sl_make_id('usr');
    $adminUser = [
      'id' => $uid,
      'uid' => $uid,
      'email' => $email,
      'displayName' => $displayName !== '' ? $displayName : 'Super Admin',
      'role' => 'super_admin',
      'assignedWebsiteIds' => [],
      'status' => 'active',
      'passwordHash' => sl_hash_password($password),
      'createdAt' => $now,
      'updatedAt' => $now,
    ];
    $db['users'][] = $adminUser;
    if (isset($body['localImport']) && is_array($body['localImport'])) {
      sl_merge_local_import($db, $body['localImport'], $uid);
    }
    sl_save_db($db);
    return [
      'status' => 200,
      'body' => ['token' => sl_sign_token($uid), 'user' => sl_public_user($adminUser)],
    ];
  });
  sl_json_out($res['status'], $res['body']);
}

if ($route === '/api/auth/login' && $method === 'POST') {
  $email = sl_normalize_email(sl_clamp_str($body['email'] ?? '', 254));
  $password = (string)($body['password'] ?? '');
  if ($email === '' || $password === '') {
    sl_json_out(400, ['error' => 'Email and password are required.']);
  }
  $adminEmail = sl_admin_email();
  $envPass = sl_env_admin_password();

  $res = sl_with_lock(function (&$db) use ($email, $password, $adminEmail, $envPass) {
    if ($envPass !== '' && $email === $adminEmail) {
      if (!hash_equals($envPass, $password)) {
        return ['status' => 401, 'body' => ['error' => 'Invalid email or password.']];
      }
      $adminUser = null;
      foreach ($db['users'] as $u) {
        if (($u['email'] ?? '') === $adminEmail) {
          $adminUser = $u;
          break;
        }
      }
      if ($adminUser === null) {
        $now = sl_now_iso();
        $uid = sl_make_id('usr');
        $adminUser = [
          'id' => $uid,
          'uid' => $uid,
          'email' => $adminEmail,
          'displayName' => 'Super Admin',
          'role' => 'super_admin',
          'assignedWebsiteIds' => [],
          'status' => 'active',
          'passwordHash' => sl_hash_password($envPass),
          'createdAt' => $now,
          'updatedAt' => $now,
        ];
        $db['users'][] = $adminUser;
        sl_save_db($db);
      }
      return ['status' => 200, 'body' => ['token' => sl_sign_token($adminUser['uid']), 'user' => sl_public_user($adminUser)]];
    }

    $found = null;
    foreach ($db['users'] as $u) {
      if (strtolower((string)($u['email'] ?? '')) === $email) {
        $found = $u;
        break;
      }
    }
    if ($found === null || !sl_verify_password($password, (string)($found['passwordHash'] ?? ''))) {
      return ['status' => 401, 'body' => ['error' => 'Invalid email or password.']];
    }
    if (($found['status'] ?? 'active') !== 'active') {
      return ['status' => 403, 'body' => ['error' => 'This account is suspended. Contact your Super Admin.']];
    }
    return ['status' => 200, 'body' => ['token' => sl_sign_token($found['uid']), 'user' => sl_public_user($found)]];
  });
  sl_json_out($res['status'], $res['body']);
}

if ($route === '/api/auth/me' && $method === 'GET') {
  $db = sl_load_db();
  $user = sl_require_auth($db);
  sl_json_out(200, ['user' => sl_public_user($user)]);
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------
if ($route === '/api/bootstrap' && $method === 'GET') {
  $db = sl_load_db();
  $user = sl_require_auth($db);
  $allSites = sl_can_access_all_websites($user);
  $assigned = $user['assignedWebsiteIds'] ?? [];

  $websites = $allSites
    ? $db['websites']
    : array_values(array_filter($db['websites'], function ($w) use ($assigned) {
        return in_array((string)($w['id'] ?? ''), $assigned, true);
      }));

  $allowedIds = array_flip(array_map(function ($w) { return (string)($w['id'] ?? ''); }, $websites));

  $tasks = $allSites
    ? $db['tasks']
    : array_values(array_filter($db['tasks'], function ($t) use ($allowedIds) {
        return isset($allowedIds[(string)($t['websiteId'] ?? '')]);
      }));

  $uid = (string)$user['uid'];
  $timeLogs = $allSites
    ? $db['timeLogs']
    : array_values(array_filter($db['timeLogs'], function ($l) use ($allowedIds, $uid) {
        return isset($allowedIds[(string)($l['websiteId'] ?? '')]) || ((string)($l['userId'] ?? '') === $uid);
      }));

  $members = [];
  foreach ($db['users'] as $u) {
    $members[] = [
      'id' => (string)$u['uid'],
      'uid' => (string)$u['uid'],
      'displayName' => (string)$u['displayName'],
      'role' => (string)$u['role'],
      'assignedWebsiteIds' => isset($u['assignedWebsiteIds']) && is_array($u['assignedWebsiteIds']) ? array_values($u['assignedWebsiteIds']) : [],
      'status' => (string)$u['status'],
      'updatedAt' => (string)$u['updatedAt'],
    ];
  }

  $groups = $db['websiteGroups'];
  usort($groups, function ($a, $b) { return strcmp((string)($a['name'] ?? ''), (string)($b['name'] ?? '')); });

  usort($websites, function ($a, $b) { return strcmp((string)($a['name'] ?? ''), (string)($b['name'] ?? '')); });
  $websitesOut = array_map(function ($w) use ($user) { return sl_sanitize_website_for_user($w, $user); }, $websites);

  usort($tasks, function ($a, $b) { return strcmp((string)($b['updatedAt'] ?? ''), (string)($a['updatedAt'] ?? '')); });
  usort($timeLogs, function ($a, $b) {
    $cmp = strcmp((string)($b['workDate'] ?? ''), (string)($a['workDate'] ?? ''));
    return $cmp !== 0 ? $cmp : strcmp((string)($b['createdAt'] ?? ''), (string)($a['createdAt'] ?? ''));
  });

  $finance = sl_has_finance($user);
  $subPartners = $finance ? $db['subPartners'] : [];
  if ($finance) {
    usort($subPartners, function ($a, $b) { return strcmp((string)($a['name'] ?? ''), (string)($b['name'] ?? '')); });
  }
  $incomes = $finance ? $db['incomes'] : [];
  if ($finance) {
    usort($incomes, function ($a, $b) { return strcmp((string)($b['date'] ?? ''), (string)($a['date'] ?? '')); });
  }
  $expenses = $finance ? $db['expenses'] : [];
  if ($finance) {
    usort($expenses, function ($a, $b) { return strcmp((string)($b['date'] ?? ''), (string)($a['date'] ?? '')); });
  }
  $withdrawals = $finance ? $db['withdrawals'] : [];
  if ($finance) {
    usort($withdrawals, function ($a, $b) { return strcmp((string)($b['date'] ?? ''), (string)($a['date'] ?? '')); });
  }

  $allUsersOut = [];
  if (sl_is_admin($user)) {
    foreach ($db['users'] as $u) $allUsersOut[] = sl_public_user($u);
  }

  sl_json_out(200, [
    'user' => sl_public_user($user),
    'websiteGroups' => array_values($groups),
    'websites' => array_values($websitesOut),
    'tasks' => array_values($tasks),
    'timeLogs' => array_values($timeLogs),
    'khataSettings' => $db['khataSettings'],
    'subPartners' => array_values($subPartners),
    'incomes' => array_values($incomes),
    'expenses' => array_values($expenses),
    'withdrawals' => array_values($withdrawals),
    'members' => $members,
    'allUsers' => $allUsersOut,
  ]);
}

// ---------------------------------------------------------------------------
// System Backup Export / Import (Admin Only)
// ---------------------------------------------------------------------------
if ($route === '/api/system/export' && $method === 'GET') {
  $db = sl_load_db();
  $user = sl_require_auth($db);
  if (!sl_is_admin($user)) {
    sl_json_out(403, ['error' => 'Admin access required.']);
  }
  sl_json_out(200, [
    'exportedAt' => sl_now_iso(),
    'websiteGroups' => $db['websiteGroups'],
    'websites' => $db['websites'],
    'credentials' => $db['credentials'],
    'khataSettings' => $db['khataSettings'],
    'subPartners' => $db['subPartners'],
    'incomes' => $db['incomes'],
    'expenses' => $db['expenses'],
    'withdrawals' => $db['withdrawals'],
    'tasks' => $db['tasks'],
    'timeLogs' => $db['timeLogs'],
  ]);
}

if ($route === '/api/system/import' && $method === 'POST') {
  $res = sl_with_lock(function (&$db) use ($body) {
    $user = sl_require_auth($db);
    if (!sl_is_admin($user)) {
      return ['status' => 403, 'body' => ['error' => 'Admin access required.']];
    }
    $counts = sl_merge_local_import($db, $body, (string)$user['uid']);
    sl_save_db($db);
    return ['status' => 200, 'body' => ['ok' => true, 'imported' => $counts]];
  });
  sl_json_out($res['status'], $res['body']);
}

// ---------------------------------------------------------------------------
// Website Groups
// ---------------------------------------------------------------------------
if ($route === '/api/groups' && $method === 'POST') {
  $res = sl_with_lock(function (&$db) use ($body) {
    $user = sl_require_auth($db);
    if (!sl_is_admin($user)) return ['status' => 403, 'body' => ['error' => 'Admin access required.']];
    $name = sl_clamp_str($body['name'] ?? '', 80);
    if ($name === '') return ['status' => 400, 'body' => ['error' => 'Group name is required.']];
    $now = sl_now_iso();
    $record = [
      'id' => sl_make_id('grp'),
      'name' => $name,
      'description' => sl_clamp_str($body['description'] ?? '', 300),
      'accentColor' => sl_clamp_str($body['accentColor'] ?? '#0f766e', 20),
      'ownerId' => (string)$user['uid'],
      'createdAt' => $now,
      'updatedAt' => $now,
    ];
    $db['websiteGroups'][] = $record;
    sl_save_db($db);
    return ['status' => 200, 'body' => $record];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/groups/([^/]+)$#', $route, $m)) {
  $groupId = urldecode($m[1]);
  if ($method === 'PATCH') {
    $res = sl_with_lock(function (&$db) use ($groupId, $body) {
      $user = sl_require_auth($db);
      if (!sl_is_admin($user)) return ['status' => 403, 'body' => ['error' => 'Admin access required.']];
      foreach ($db['websiteGroups'] as &$g) {
        if (($g['id'] ?? '') === $groupId) {
          $g['name'] = sl_clamp_str(!empty($body['name']) ? $body['name'] : $g['name'], 80);
          $g['description'] = sl_clamp_str($body['description'] ?? $g['description'], 300);
          $g['accentColor'] = sl_clamp_str(!empty($body['accentColor']) ? $body['accentColor'] : $g['accentColor'], 20);
          $g['updatedAt'] = sl_now_iso();
          sl_save_db($db);
          return ['status' => 200, 'body' => $g];
        }
      }
      unset($g);
      return ['status' => 404, 'body' => ['error' => 'Group not found.']];
    });
    sl_json_out($res['status'], $res['body']);
  }
  if ($method === 'DELETE') {
    $res = sl_with_lock(function (&$db) use ($groupId) {
      $user = sl_require_auth($db);
      if (!sl_is_admin($user)) return ['status' => 403, 'body' => ['error' => 'Admin access required.']];
      $db['websiteGroups'] = array_values(array_filter($db['websiteGroups'], function ($g) use ($groupId) {
        return ($g['id'] ?? '') !== $groupId;
      }));
      foreach ($db['websites'] as &$w) {
        if (($w['groupId'] ?? '') === $groupId) $w['groupId'] = '';
      }
      unset($w);
      sl_save_db($db);
      return ['status' => 200, 'body' => ['ok' => true]];
    });
    sl_json_out($res['status'], $res['body']);
  }
}

// ---------------------------------------------------------------------------
// Websites, PPI Analytics, GSC, Credentials
// ---------------------------------------------------------------------------
if ($route === '/api/websites' && $method === 'POST') {
  $res = sl_with_lock(function (&$db) use ($body) {
    $user = sl_require_auth($db);
    if (!sl_is_admin($user)) return ['status' => 403, 'body' => ['error' => 'Admin access required.']];
    $name = sl_clamp_str($body['name'] ?? '', 100);
    $rawDomain = preg_replace('#^https?://#i', '', (string)($body['domain'] ?? ''));
    $domain = sl_clamp_str(rtrim((string)$rawDomain, '/'), 180);
    if ($name === '' || $domain === '') {
      return ['status' => 400, 'body' => ['error' => 'Website name and domain are required.']];
    }
    $assignedUserIds = [];
    if (isset($body['assignedUserIds']) && is_array($body['assignedUserIds'])) {
      foreach (array_slice($body['assignedUserIds'], 0, 50) as $id) {
        $s = sl_clamp_str($id, 128);
        if ($s !== '') $assignedUserIds[] = $s;
      }
    }
    $siteGmail = sl_clamp_str(strtolower((string)($body['siteGmail'] ?? ($body['gscEmail'] ?? ''))), 254);
    $gscEmail = sl_clamp_str(strtolower((string)($body['gscEmail'] ?? ($siteGmail !== '' ? $siteGmail : ''))), 254);
    $status = (string)($body['status'] ?? 'active');
    if (!in_array($status, ['active', 'building', 'paused', 'sold'], true)) $status = 'active';
    $rd = (string)($body['renewalDate'] ?? '');
    $now = sl_now_iso();
    $record = [
      'id' => sl_make_id('site'),
      'name' => $name,
      'domain' => $domain,
      'groupId' => sl_clamp_str($body['groupId'] ?? '', 128),
      'category' => sl_clamp_str($body['category'] ?? 'Content / Niche', 60),
      'monetizationNetwork' => sl_clamp_str($body['monetizationNetwork'] ?? 'QashAds', 60),
      'status' => $status,
      'gscEmail' => $gscEmail,
      'gscPropertyUrl' => sl_clamp_str($body['gscPropertyUrl'] ?? '', 256),
      'hostingProvider' => sl_clamp_str($body['hostingProvider'] ?? '', 100),
      'domainRegistrar' => sl_clamp_str($body['domainRegistrar'] ?? '', 100),
      'renewalDate' => preg_match('/^\d{4}-\d{2}-\d{2}$/', $rd) ? $rd : '',
      'monthlyTargetPkr' => sl_clamp_num($body['monthlyTargetPkr'] ?? 0, 0, 1000000000),
      'notes' => sl_clamp_str($body['notes'] ?? '', 2000),
      'wpAdminUrl' => sl_safe_http_url(!empty($body['wpAdminUrl']) ? $body['wpAdminUrl'] : 'https://' . $domain . '/wp-admin', 300),
      'wpUsername' => sl_clamp_str($body['wpUsername'] ?? '', 180),
      'wpPassword' => sl_clamp_str($body['wpPassword'] ?? '', 300),
      'siteGmail' => $siteGmail,
      'siteGmailPassword' => sl_clamp_str($body['siteGmailPassword'] ?? '', 300),
      'adTrackingUrl' => sl_safe_http_url($body['adTrackingUrl'] ?? '', 400),
      'ppiScript' => sl_clamp_str($body['ppiScript'] ?? '', 8000),
      'ppiStatsUrl' => sl_safe_http_url($body['ppiStatsUrl'] ?? '', 500),
      'assignedUserIds' => $assignedUserIds,
      'gscClicks28d' => 0,
      'gscImpressions28d' => 0,
      'gscCtr28d' => 0,
      'gscAvgPosition28d' => 0,
      'gscLastSyncedAt' => '',
      'gscDailyMetrics' => [],
      'gscTopQueries' => [],
      'createdBy' => (string)$user['uid'],
      'createdAt' => $now,
      'updatedAt' => $now,
    ];
    $db['websites'][] = $record;
    sl_sync_website_editor_assignments($db, $record['id'], $assignedUserIds);
    sl_save_db($db);
    return ['status' => 200, 'body' => $record];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/websites/([^/]+)/ppi-analytics$#', $route, $m) && $method === 'PATCH') {
  $siteId = urldecode($m[1]);
  $res = sl_with_lock(function (&$db) use ($siteId, $body) {
    $user = sl_require_auth($db);
    $foundIdx = -1;
    foreach ($db['websites'] as $idx => $w) {
      if (($w['id'] ?? '') === $siteId) { $foundIdx = $idx; break; }
    }
    if ($foundIdx < 0) return ['status' => 404, 'body' => ['error' => 'Website not found.']];
    if (!sl_can_edit_tasks_on_website($user, $siteId)) {
      return ['status' => 403, 'body' => ['error' => 'No permission to update PPI analytics for this site.']];
    }
    $site =& $db['websites'][$foundIdx];
    if (array_key_exists('ppiScript', $body) && sl_is_admin($user)) {
      $site['ppiScript'] = sl_clamp_str($body['ppiScript'], 8000);
    }
    if (array_key_exists('ppiStatsUrl', $body)) {
      $site['ppiStatsUrl'] = sl_safe_http_url($body['ppiStatsUrl'], 500);
    }
    if (isset($body['ppiAnalytics']) && is_array($body['ppiAnalytics'])) {
      $a = $body['ppiAnalytics'];
      $dailyRows = [];
      if (isset($a['dailyRows']) && is_array($a['dailyRows'])) {
        foreach (array_slice($a['dailyRows'], 0, 90) as $r) {
          if (!is_array($r)) continue;
          $d = (string)($r['date'] ?? '');
          $dailyRows[] = [
            'date' => preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) ? $d : gmdate('Y-m-d'),
            'impressions' => sl_clamp_num($r['impressions'] ?? 0, 0, 1000000000),
            'uniqueWins' => sl_clamp_num($r['uniqueWins'] ?? 0, 0, 1000000000),
            'validWindows' => sl_clamp_num($r['validWindows'] ?? 0, 0, 1000000000),
            'validMac' => sl_clamp_num($r['validMac'] ?? 0, 0, 1000000000),
            'conversions' => sl_clamp_num($r['conversions'] ?? 0, 0, 1000000000),
          ];
        }
      }
      $topCountries = [];
      if (isset($a['topCountries']) && is_array($a['topCountries'])) {
        foreach (array_slice($a['topCountries'], 0, 30) as $c) {
          if (!is_array($c)) continue;
          $code = strtoupper(sl_clamp_str($c['code'] ?? '', 6));
          $topCountries[] = [
            'code' => $code !== '' ? $code : 'XX',
            'name' => sl_clamp_str($c['name'] ?? '', 80) ?: 'Unknown',
            'clicks' => sl_clamp_num($c['clicks'] ?? 0, 0, 1000000000),
            'sharePct' => sl_clamp_num($c['sharePct'] ?? 0, 0, 100),
          ];
        }
      }
      $site['ppiAnalytics'] = [
        'publisherTag' => sl_clamp_str($a['publisherTag'] ?? '', 60),
        'publisherId' => sl_clamp_str($a['publisherId'] ?? '', 80),
        'lastSyncedAt' => sl_clamp_str($a['lastSyncedAt'] ?? sl_now_iso(), 40),
        'windowsClicks' => sl_clamp_num($a['windowsClicks'] ?? 0, 0, 1000000000),
        'macClicks' => sl_clamp_num($a['macClicks'] ?? 0, 0, 1000000000),
        'lifetimeImpressions' => sl_clamp_num($a['lifetimeImpressions'] ?? 0, 0, 10000000000),
        'lifetimeConversions' => sl_clamp_num($a['lifetimeConversions'] ?? 0, 0, 1000000000),
        'dailyRows' => $dailyRows,
        'topCountries' => $topCountries,
      ];
    }
    $site['updatedAt'] = sl_now_iso();
    $out = sl_sanitize_website_for_user($site, $user);
    sl_save_db($db);
    return ['status' => 200, 'body' => $out];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/websites/([^/]+)/gsc$#', $route, $m) && $method === 'PATCH') {
  $siteId = urldecode($m[1]);
  $res = sl_with_lock(function (&$db) use ($siteId, $body) {
    $user = sl_require_auth($db);
    $foundIdx = -1;
    foreach ($db['websites'] as $idx => $w) {
      if (($w['id'] ?? '') === $siteId) { $foundIdx = $idx; break; }
    }
    if ($foundIdx < 0) return ['status' => 404, 'body' => ['error' => 'Website not found.']];
    if (!sl_can_edit_tasks_on_website($user, $siteId)) {
      return ['status' => 403, 'body' => ['error' => 'No permission to update Search Console data for this site.']];
    }
    $site =& $db['websites'][$foundIdx];
    $site['gscEmail'] = sl_clamp_str(strtolower((string)($body['gscEmail'] ?? $site['gscEmail'])), 254);
    $site['gscPropertyUrl'] = sl_clamp_str($body['gscPropertyUrl'] ?? $site['gscPropertyUrl'], 256);
    $site['gscClicks28d'] = sl_clamp_num($body['gscClicks28d'] ?? 0, 0, 1000000000);
    $site['gscImpressions28d'] = sl_clamp_num($body['gscImpressions28d'] ?? 0, 0, 10000000000);
    $site['gscCtr28d'] = sl_clamp_num($body['gscCtr28d'] ?? 0, 0, 100);
    $site['gscAvgPosition28d'] = sl_clamp_num($body['gscAvgPosition28d'] ?? 0, 0, 1000);
    $site['gscLastSyncedAt'] = sl_clamp_str($body['gscLastSyncedAt'] ?? sl_now_iso(), 40);
    if (isset($body['gscDailyMetrics']) && is_array($body['gscDailyMetrics'])) {
      $site['gscDailyMetrics'] = array_slice($body['gscDailyMetrics'], 0, 90);
    }
    if (isset($body['gscTopQueries']) && is_array($body['gscTopQueries'])) {
      $site['gscTopQueries'] = array_slice($body['gscTopQueries'], 0, 25);
    }
    $site['updatedAt'] = sl_now_iso();
    $out = sl_sanitize_website_for_user($site, $user);
    sl_save_db($db);
    return ['status' => 200, 'body' => $out];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/websites/([^/]+)/credentials/([^/]+)$#', $route, $m) && $method === 'DELETE') {
  $siteId = urldecode($m[1]);
  $credId = urldecode($m[2]);
  $res = sl_with_lock(function (&$db) use ($siteId, $credId) {
    $user = sl_require_auth($db);
    if (!sl_is_admin($user)) return ['status' => 403, 'body' => ['error' => 'Credential vault is restricted to Admin roles.']];
    $db['credentials'] = array_values(array_filter($db['credentials'], function ($c) use ($siteId, $credId) {
      return !(($c['websiteId'] ?? '') === $siteId && ($c['id'] ?? '') === $credId);
    }));
    sl_save_db($db);
    return ['status' => 200, 'body' => ['ok' => true]];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/websites/([^/]+)/credentials$#', $route, $m)) {
  $siteId = urldecode($m[1]);
  if ($method === 'GET') {
    $db = sl_load_db();
    $user = sl_require_auth($db);
    if (!sl_is_admin($user)) sl_json_out(403, ['error' => 'Credential vault is restricted to Admin roles.']);
    $items = array_values(array_filter($db['credentials'], function ($c) use ($siteId) {
      return ($c['websiteId'] ?? '') === $siteId;
    }));
    sl_json_out(200, $items);
  }
  if ($method === 'POST') {
    $res = sl_with_lock(function (&$db) use ($siteId, $body) {
      $user = sl_require_auth($db);
      if (!sl_is_admin($user)) return ['status' => 403, 'body' => ['error' => 'Credential vault is restricted to Admin roles.']];
      $siteExists = false;
      foreach ($db['websites'] as $w) {
        if (($w['id'] ?? '') === $siteId) { $siteExists = true; break; }
      }
      if (!$siteExists) return ['status' => 404, 'body' => ['error' => 'Website not found.']];
      $label = sl_clamp_str($body['label'] ?? '', 80);
      $username = sl_clamp_str($body['username'] ?? '', 180);
      $secretValue = sl_clamp_str($body['secretValue'] ?? '', 300);
      if ($label === '' || $username === '' || $secretValue === '') {
        return ['status' => 400, 'body' => ['error' => 'Label, username, and password are required.']];
      }
      $now = sl_now_iso();
      $record = [
        'id' => sl_make_id('cred'),
        'websiteId' => $siteId,
        'label' => $label,
        'loginUrl' => sl_safe_http_url($body['loginUrl'] ?? '', 300),
        'username' => $username,
        'secretValue' => $secretValue,
        'notes' => sl_clamp_str($body['notes'] ?? '', 500),
        'updatedBy' => (string)$user['uid'],
        'createdAt' => $now,
        'updatedAt' => $now,
      ];
      $db['credentials'][] = $record;
      sl_save_db($db);
      return ['status' => 200, 'body' => $record];
    });
    sl_json_out($res['status'], $res['body']);
  }
}

if (preg_match('#^/api/websites/([^/]+)$#', $route, $m)) {
  $siteId = urldecode($m[1]);
  if ($method === 'PATCH') {
    $res = sl_with_lock(function (&$db) use ($siteId, $body) {
      $user = sl_require_auth($db);
      if (!sl_is_admin($user)) return ['status' => 403, 'body' => ['error' => 'Admin access required.']];
      $foundIdx = -1;
      foreach ($db['websites'] as $idx => $w) {
        if (($w['id'] ?? '') === $siteId) { $foundIdx = $idx; break; }
      }
      if ($foundIdx < 0) return ['status' => 404, 'body' => ['error' => 'Website not found.']];
      $site =& $db['websites'][$foundIdx];
      $site['name'] = sl_clamp_str(!empty($body['name']) ? $body['name'] : $site['name'], 100);
      if (!empty($body['domain'])) {
        $rawDomain = preg_replace('#^https?://#i', '', (string)$body['domain']);
        $site['domain'] = sl_clamp_str(rtrim((string)$rawDomain, '/'), 180);
      }
      $site['groupId'] = sl_clamp_str($body['groupId'] ?? $site['groupId'], 128);
      $site['category'] = sl_clamp_str($body['category'] ?? $site['category'], 60);
      $site['monetizationNetwork'] = sl_clamp_str($body['monetizationNetwork'] ?? $site['monetizationNetwork'], 60);
      if (isset($body['status']) && in_array($body['status'], ['active', 'building', 'paused', 'sold'], true)) {
        $site['status'] = $body['status'];
      }
      $site['gscEmail'] = sl_clamp_str(strtolower((string)($body['gscEmail'] ?? $site['gscEmail'])), 254);
      $site['gscPropertyUrl'] = sl_clamp_str($body['gscPropertyUrl'] ?? $site['gscPropertyUrl'], 256);
      $site['hostingProvider'] = sl_clamp_str($body['hostingProvider'] ?? $site['hostingProvider'], 100);
      $site['domainRegistrar'] = sl_clamp_str($body['domainRegistrar'] ?? $site['domainRegistrar'], 100);
      $rd = (string)($body['renewalDate'] ?? $site['renewalDate']);
      $site['renewalDate'] = preg_match('/^\d{4}-\d{2}-\d{2}$/', $rd) ? $rd : '';
      $site['monthlyTargetPkr'] = sl_clamp_num($body['monthlyTargetPkr'] ?? $site['monthlyTargetPkr'], 0, 1000000000);
      $site['notes'] = sl_clamp_str($body['notes'] ?? $site['notes'], 2000);
      if (array_key_exists('wpAdminUrl', $body)) $site['wpAdminUrl'] = sl_safe_http_url($body['wpAdminUrl'], 300);
      if (array_key_exists('wpUsername', $body)) $site['wpUsername'] = sl_clamp_str($body['wpUsername'], 180);
      if (array_key_exists('wpPassword', $body)) $site['wpPassword'] = sl_clamp_str($body['wpPassword'], 300);
      if (array_key_exists('siteGmail', $body)) {
        $site['siteGmail'] = sl_clamp_str(strtolower((string)$body['siteGmail']), 254);
        if ($site['gscEmail'] === '' && $site['siteGmail'] !== '') $site['gscEmail'] = $site['siteGmail'];
      }
      if (array_key_exists('siteGmailPassword', $body)) $site['siteGmailPassword'] = sl_clamp_str($body['siteGmailPassword'], 300);
      if (array_key_exists('adTrackingUrl', $body)) $site['adTrackingUrl'] = sl_safe_http_url($body['adTrackingUrl'], 400);
      if (array_key_exists('ppiScript', $body)) $site['ppiScript'] = sl_clamp_str($body['ppiScript'], 8000);
      if (array_key_exists('ppiStatsUrl', $body)) $site['ppiStatsUrl'] = sl_safe_http_url($body['ppiStatsUrl'], 500);
      if (isset($body['assignedUserIds']) && is_array($body['assignedUserIds'])) {
        $assigned = [];
        foreach (array_slice($body['assignedUserIds'], 0, 50) as $id) {
          $s = sl_clamp_str($id, 128);
          if ($s !== '') $assigned[] = $s;
        }
        $site['assignedUserIds'] = $assigned;
        sl_sync_website_editor_assignments($db, $siteId, $assigned);
      }
      $site['updatedAt'] = sl_now_iso();
      $out = $site;
      sl_save_db($db);
      return ['status' => 200, 'body' => $out];
    });
    sl_json_out($res['status'], $res['body']);
  }
  if ($method === 'DELETE') {
    $res = sl_with_lock(function (&$db) use ($siteId) {
      $user = sl_require_auth($db);
      if (!sl_is_admin($user)) return ['status' => 403, 'body' => ['error' => 'Admin access required.']];
      $db['websites'] = array_values(array_filter($db['websites'], function ($w) use ($siteId) {
        return ($w['id'] ?? '') !== $siteId;
      }));
      $db['credentials'] = array_values(array_filter($db['credentials'], function ($c) use ($siteId) {
        return ($c['websiteId'] ?? '') !== $siteId;
      }));
      foreach ($db['users'] as &$u) {
        $u['assignedWebsiteIds'] = array_values(array_filter($u['assignedWebsiteIds'] ?? [], function ($id) use ($siteId) {
          return $id !== $siteId;
        }));
      }
      unset($u);
      foreach ($db['subPartners'] as &$sp) {
        $sp['websiteIds'] = array_values(array_filter($sp['websiteIds'] ?? [], function ($id) use ($siteId) {
          return $id !== $siteId;
        }));
      }
      unset($sp);
      sl_save_db($db);
      return ['status' => 200, 'body' => ['ok' => true]];
    });
    sl_json_out($res['status'], $res['body']);
  }
}

// ---------------------------------------------------------------------------
// Khata Settings, Incomes, Expenses, Withdrawals, Sub-Partners
// ---------------------------------------------------------------------------
if ($route === '/api/khata/settings' && $method === 'PUT') {
  $res = sl_with_lock(function (&$db) use ($body) {
    $user = sl_require_auth($db);
    if (!sl_has_finance($user)) return ['status' => 403, 'body' => ['error' => 'Finance access required.']];
    $shareA = (int)sl_clamp_num(round((float)($body['partnerASharePct'] ?? 50)), 0, 100);
    $def = sl_default_khata();
    $db['khataSettings'] = array_merge($db['khataSettings'], [
      'title' => sl_clamp_str(!empty($body['title']) ? $body['title'] : $def['title'], 120),
      'currency' => sl_clamp_str(!empty($body['currency']) ? $body['currency'] : 'PKR', 10),
      'partnerAName' => sl_clamp_str(!empty($body['partnerAName']) ? $body['partnerAName'] : 'Aoun', 60),
      'partnerASharePct' => $shareA,
      'partnerBName' => sl_clamp_str(!empty($body['partnerBName']) ? $body['partnerBName'] : 'Sajjad', 60),
      'partnerBSharePct' => 100 - $shareA,
      'defaultExchangeRate' => sl_clamp_num(!empty($body['defaultExchangeRate']) ? $body['defaultExchangeRate'] : 278, 1, 100000),
      'updatedBy' => (string)$user['uid'],
      'updatedAt' => sl_now_iso(),
    ]);
    sl_save_db($db);
    return ['status' => 200, 'body' => $db['khataSettings']];
  });
  sl_json_out($res['status'], $res['body']);
}

if ($route === '/api/khata/baseline' && $method === 'POST') {
  $res = sl_with_lock(function (&$db) {
    $user = sl_require_auth($db);
    if (!sl_has_finance($user)) return ['status' => 403, 'body' => ['error' => 'Finance access required.']];
    $now = sl_now_iso();
    $def = sl_default_khata();
    $def['updatedBy'] = (string)$user['uid'];
    $def['createdAt'] = $now;
    $def['updatedAt'] = $now;
    $db['khataSettings'] = $def;
    $db['expenses'][] = [
      'id' => sl_make_id('exp'),
      'date' => '2026-11-01',
      'monthKey' => '2026-11',
      'websiteId' => '',
      'websiteName' => 'Shared Operations',
      'category' => 'Domain Renewal',
      'description' => 'Initial QashAds Shared Expense (Imported from Khata Sheet)',
      'amountPkr' => 1979,
      'paidBy' => 'partner_b',
      'notes' => 'Matches baseline sheet entry paid out-of-pocket by Sajjad (PKR 1,979).',
      'recordedBy' => (string)$user['uid'],
      'createdAt' => $now,
      'updatedAt' => $now,
    ];
    sl_save_db($db);
    return ['status' => 200, 'body' => ['ok' => true]];
  });
  sl_json_out($res['status'], $res['body']);
}

if ($route === '/api/incomes' && $method === 'POST') {
  $res = sl_with_lock(function (&$db) use ($body) {
    $user = sl_require_auth($db);
    if (!sl_has_finance($user)) return ['status' => 403, 'body' => ['error' => 'Finance access required.']];
    $date = sl_ensure_date_str($body['date'] ?? '');
    $now = sl_now_iso();
    $record = [
      'id' => sl_make_id('inc'),
      'date' => $date,
      'monthKey' => substr($date, 0, 7),
      'websiteId' => sl_clamp_str($body['websiteId'] ?? '', 128),
      'websiteName' => sl_clamp_str($body['websiteName'] ?? 'General / QashAds Pool', 100),
      'source' => sl_clamp_str($body['source'] ?? 'QashAds', 60),
      'amountUsd' => sl_clamp_num($body['amountUsd'] ?? 0, 0, 10000000),
      'exchangeRate' => sl_clamp_num(!empty($body['exchangeRate']) ? $body['exchangeRate'] : 278, 1, 100000),
      'deductionPkr' => sl_clamp_num($body['deductionPkr'] ?? 0, 0, 1000000000),
      'netAmountPkr' => sl_clamp_num($body['netAmountPkr'] ?? 0, 0, 10000000000),
      'notes' => sl_clamp_str($body['notes'] ?? '', 500),
      'recordedBy' => (string)$user['uid'],
      'createdAt' => $now,
      'updatedAt' => $now,
    ];
    $db['incomes'][] = $record;
    sl_save_db($db);
    return ['status' => 200, 'body' => $record];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/incomes/([^/]+)$#', $route, $m) && $method === 'DELETE') {
  $id = urldecode($m[1]);
  $res = sl_with_lock(function (&$db) use ($id) {
    $user = sl_require_auth($db);
    if (!sl_has_finance($user)) return ['status' => 403, 'body' => ['error' => 'Finance access required.']];
    $db['incomes'] = array_values(array_filter($db['incomes'], function ($i) use ($id) { return ($i['id'] ?? '') !== $id; }));
    sl_save_db($db);
    return ['status' => 200, 'body' => ['ok' => true]];
  });
  sl_json_out($res['status'], $res['body']);
}

if ($route === '/api/expenses' && $method === 'POST') {
  $res = sl_with_lock(function (&$db) use ($body) {
    $user = sl_require_auth($db);
    if (!sl_has_finance($user)) return ['status' => 403, 'body' => ['error' => 'Finance access required.']];
    $date = sl_ensure_date_str($body['date'] ?? '');
    $now = sl_now_iso();
    $rawPaidBy = sl_clamp_str($body['paidBy'] ?? 'shared_pool', 128);
    $validPaidBy = in_array($rawPaidBy, ['shared_pool', 'partner_a', 'partner_b'], true);
    if (!$validPaidBy) {
      foreach ($db['subPartners'] as $sp) {
        if (($sp['id'] ?? '') === $rawPaidBy) { $validPaidBy = true; break; }
      }
    }
    $paidBy = $validPaidBy ? $rawPaidBy : 'shared_pool';
    $record = [
      'id' => sl_make_id('exp'),
      'date' => $date,
      'monthKey' => substr($date, 0, 7),
      'websiteId' => sl_clamp_str($body['websiteId'] ?? '', 128),
      'websiteName' => sl_clamp_str($body['websiteName'] ?? 'Shared Operations', 100),
      'category' => sl_clamp_str($body['category'] ?? 'Other', 60),
      'description' => sl_clamp_str($body['description'] ?? '', 240),
      'amountPkr' => sl_clamp_num($body['amountPkr'] ?? 1, 1, 10000000000),
      'paidBy' => $paidBy,
      'notes' => sl_clamp_str($body['notes'] ?? '', 500),
      'recordedBy' => (string)$user['uid'],
      'createdAt' => $now,
      'updatedAt' => $now,
    ];
    $db['expenses'][] = $record;
    sl_save_db($db);
    return ['status' => 200, 'body' => $record];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/expenses/([^/]+)$#', $route, $m) && $method === 'DELETE') {
  $id = urldecode($m[1]);
  $res = sl_with_lock(function (&$db) use ($id) {
    $user = sl_require_auth($db);
    if (!sl_has_finance($user)) return ['status' => 403, 'body' => ['error' => 'Finance access required.']];
    $db['expenses'] = array_values(array_filter($db['expenses'], function ($e) use ($id) { return ($e['id'] ?? '') !== $id; }));
    sl_save_db($db);
    return ['status' => 200, 'body' => ['ok' => true]];
  });
  sl_json_out($res['status'], $res['body']);
}

if ($route === '/api/withdrawals' && $method === 'POST') {
  $res = sl_with_lock(function (&$db) use ($body) {
    $user = sl_require_auth($db);
    if (!sl_has_finance($user)) return ['status' => 403, 'body' => ['error' => 'Finance access required.']];
    $date = sl_ensure_date_str($body['date'] ?? '');
    $now = sl_now_iso();
    $rawPartner = sl_clamp_str($body['partner'] ?? 'partner_a', 128);
    $validPartner = ($rawPartner === 'partner_a' || $rawPartner === 'partner_b');
    if (!$validPartner) {
      foreach ($db['subPartners'] as $sp) {
        if (($sp['id'] ?? '') === $rawPartner) { $validPartner = true; break; }
      }
    }
    $partner = $validPartner ? $rawPartner : 'partner_a';
    $record = [
      'id' => sl_make_id('wdr'),
      'date' => $date,
      'monthKey' => substr($date, 0, 7),
      'partner' => $partner,
      'amountPkr' => sl_clamp_num($body['amountPkr'] ?? 1, 1, 10000000000),
      'method' => sl_clamp_str($body['method'] ?? 'Bank Transfer', 60),
      'notes' => sl_clamp_str($body['notes'] ?? '', 500),
      'recordedBy' => (string)$user['uid'],
      'createdAt' => $now,
      'updatedAt' => $now,
    ];
    $db['withdrawals'][] = $record;
    sl_save_db($db);
    return ['status' => 200, 'body' => $record];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/withdrawals/([^/]+)$#', $route, $m) && $method === 'DELETE') {
  $id = urldecode($m[1]);
  $res = sl_with_lock(function (&$db) use ($id) {
    $user = sl_require_auth($db);
    if (!sl_has_finance($user)) return ['status' => 403, 'body' => ['error' => 'Finance access required.']];
    $db['withdrawals'] = array_values(array_filter($db['withdrawals'], function ($w) use ($id) { return ($w['id'] ?? '') !== $id; }));
    sl_save_db($db);
    return ['status' => 200, 'body' => ['ok' => true]];
  });
  sl_json_out($res['status'], $res['body']);
}

if ($route === '/api/khata/sub-partners' && $method === 'POST') {
  $res = sl_with_lock(function (&$db) use ($body) {
    $user = sl_require_auth($db);
    if (!sl_has_finance($user)) return ['status' => 403, 'body' => ['error' => 'Finance access required.']];
    $name = sl_clamp_str($body['name'] ?? '', 80);
    if ($name === '') return ['status' => 400, 'body' => ['error' => 'Partner name is required.']];
    $scope = ($body['scope'] ?? '') === 'all_websites' ? 'all_websites' : 'specific_websites';
    $websiteIds = [];
    if ($scope === 'specific_websites' && isset($body['websiteIds']) && is_array($body['websiteIds'])) {
      foreach (array_slice($body['websiteIds'], 0, 100) as $id) {
        $s = sl_clamp_str($id, 128);
        if ($s !== '') $websiteIds[] = $s;
      }
    }
    $now = sl_now_iso();
    $record = [
      'id' => sl_make_id('sp'),
      'name' => $name,
      'email' => sl_clamp_str(strtolower((string)($body['email'] ?? '')), 254),
      'sharePct' => sl_clamp_num($body['sharePct'] ?? 10, 1, 95),
      'scope' => $scope,
      'websiteIds' => $websiteIds,
      'basis' => ($body['basis'] ?? '') === 'gross_revenue' ? 'gross_revenue' : 'net_profit',
      'status' => ($body['status'] ?? '') === 'paused' ? 'paused' : 'active',
      'notes' => sl_clamp_str($body['notes'] ?? '', 500),
      'createdBy' => (string)$user['uid'],
      'createdAt' => $now,
      'updatedAt' => $now,
    ];
    $db['subPartners'][] = $record;
    sl_save_db($db);
    return ['status' => 200, 'body' => $record];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/khata/sub-partners/([^/]+)$#', $route, $m)) {
  $spId = urldecode($m[1]);
  if ($method === 'PATCH') {
    $res = sl_with_lock(function (&$db) use ($spId, $body) {
      $user = sl_require_auth($db);
      if (!sl_has_finance($user)) return ['status' => 403, 'body' => ['error' => 'Finance access required.']];
      foreach ($db['subPartners'] as &$p) {
        if (($p['id'] ?? '') === $spId) {
          $p['name'] = sl_clamp_str(!empty($body['name']) ? $body['name'] : $p['name'], 80);
          if (array_key_exists('email', $body)) $p['email'] = sl_clamp_str(strtolower((string)$body['email']), 254);
          if (array_key_exists('sharePct', $body)) $p['sharePct'] = sl_clamp_num($body['sharePct'], 1, 95);
          if (isset($body['scope']) && in_array($body['scope'], ['all_websites', 'specific_websites'], true)) $p['scope'] = $body['scope'];
          if (isset($body['websiteIds']) && is_array($body['websiteIds'])) {
            $wids = [];
            if ($p['scope'] === 'specific_websites') {
              foreach (array_slice($body['websiteIds'], 0, 100) as $id) {
                $s = sl_clamp_str($id, 128);
                if ($s !== '') $wids[] = $s;
              }
            }
            $p['websiteIds'] = $wids;
          }
          if (isset($body['basis']) && in_array($body['basis'], ['gross_revenue', 'net_profit'], true)) $p['basis'] = $body['basis'];
          if (isset($body['status']) && in_array($body['status'], ['active', 'paused'], true)) $p['status'] = $body['status'];
          if (array_key_exists('notes', $body)) $p['notes'] = sl_clamp_str($body['notes'], 500);
          $p['updatedAt'] = sl_now_iso();
          sl_save_db($db);
          return ['status' => 200, 'body' => $p];
        }
      }
      unset($p);
      return ['status' => 404, 'body' => ['error' => 'Sub-partner not found.']];
    });
    sl_json_out($res['status'], $res['body']);
  }
  if ($method === 'DELETE') {
    $res = sl_with_lock(function (&$db) use ($spId) {
      $user = sl_require_auth($db);
      if (!sl_has_finance($user)) return ['status' => 403, 'body' => ['error' => 'Finance access required.']];
      $db['subPartners'] = array_values(array_filter($db['subPartners'], function ($p) use ($spId) {
        return ($p['id'] ?? '') !== $spId;
      }));
      sl_save_db($db);
      return ['status' => 200, 'body' => ['ok' => true]];
    });
    sl_json_out($res['status'], $res['body']);
  }
}

// ---------------------------------------------------------------------------
// Tasks & Time Logs
// ---------------------------------------------------------------------------
if ($route === '/api/tasks' && $method === 'POST') {
  $res = sl_with_lock(function (&$db) use ($body) {
    $user = sl_require_auth($db);
    $websiteId = sl_clamp_str($body['websiteId'] ?? '', 128);
    $site = null;
    foreach ($db['websites'] as $w) {
      if (($w['id'] ?? '') === $websiteId) { $site = $w; break; }
    }
    if ($site === null) return ['status' => 400, 'body' => ['error' => 'Valid website is required.']];
    if (!sl_can_edit_tasks_on_website($user, $websiteId)) {
      return ['status' => 403, 'body' => ['error' => 'Not authorized to create tasks for this website.']];
    }
    $title = sl_clamp_str($body['title'] ?? '', 160);
    if ($title === '') return ['status' => 400, 'body' => ['error' => 'Task title is required.']];
    $now = sl_now_iso();
    $dd = (string)($body['dueDate'] ?? '');
    $record = [
      'id' => sl_make_id('tsk'),
      'websiteId' => $site['id'],
      'websiteName' => $site['name'],
      'title' => $title,
      'description' => sl_clamp_str($body['description'] ?? '', 1500),
      'category' => sl_clamp_str($body['category'] ?? 'SEO', 40),
      'priority' => in_array($body['priority'] ?? '', ['low', 'medium', 'high', 'urgent'], true) ? $body['priority'] : 'medium',
      'status' => in_array($body['status'] ?? '', ['todo', 'in_progress', 'review', 'done'], true) ? $body['status'] : 'todo',
      'assigneeUid' => sl_clamp_str($body['assigneeUid'] ?? '', 128),
      'assigneeName' => sl_clamp_str($body['assigneeName'] ?? 'Unassigned', 100),
      'dueDate' => preg_match('/^\d{4}-\d{2}-\d{2}$/', $dd) ? $dd : '',
      'estimatedMinutes' => sl_clamp_num($body['estimatedMinutes'] ?? 0, 0, 100000),
      'loggedMinutes' => 0,
      'createdBy' => (string)$user['uid'],
      'createdAt' => $now,
      'updatedAt' => $now,
    ];
    $db['tasks'][] = $record;
    sl_save_db($db);
    return ['status' => 200, 'body' => $record];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/tasks/([^/]+)$#', $route, $m)) {
  $taskId = urldecode($m[1]);
  if ($method === 'PATCH') {
    $res = sl_with_lock(function (&$db) use ($taskId, $body) {
      $user = sl_require_auth($db);
      $foundIdx = -1;
      foreach ($db['tasks'] as $idx => $t) {
        if (($t['id'] ?? '') === $taskId) { $foundIdx = $idx; break; }
      }
      if ($foundIdx < 0) return ['status' => 404, 'body' => ['error' => 'Task not found.']];
      $task =& $db['tasks'][$foundIdx];
      if (!sl_can_edit_tasks_on_website($user, (string)$task['websiteId'])) {
        return ['status' => 403, 'body' => ['error' => 'Not authorized to update this task.']];
      }
      if (($task['status'] ?? '') === 'done' && !sl_is_admin($user)) {
        return ['status' => 403, 'body' => ['error' => 'Completed tasks can only be modified by an Admin.']];
      }
      if (array_key_exists('title', $body)) $task['title'] = sl_clamp_str($body['title'], 160);
      if (array_key_exists('description', $body)) $task['description'] = sl_clamp_str($body['description'], 1500);
      if (array_key_exists('category', $body)) $task['category'] = sl_clamp_str($body['category'], 40);
      if (isset($body['priority']) && in_array($body['priority'], ['low', 'medium', 'high', 'urgent'], true)) $task['priority'] = $body['priority'];
      if (isset($body['status']) && in_array($body['status'], ['todo', 'in_progress', 'review', 'done'], true)) $task['status'] = $body['status'];
      if (array_key_exists('assigneeUid', $body)) $task['assigneeUid'] = sl_clamp_str($body['assigneeUid'], 128);
      if (array_key_exists('assigneeName', $body)) $task['assigneeName'] = sl_clamp_str($body['assigneeName'], 100);
      if (array_key_exists('dueDate', $body)) {
        $d = (string)$body['dueDate'];
        $task['dueDate'] = preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) ? $d : '';
      }
      if (array_key_exists('estimatedMinutes', $body)) $task['estimatedMinutes'] = sl_clamp_num($body['estimatedMinutes'], 0, 100000);
      if (array_key_exists('loggedMinutes', $body)) $task['loggedMinutes'] = sl_clamp_num($body['loggedMinutes'], 0, 1000000);
      $task['updatedAt'] = sl_now_iso();
      sl_save_db($db);
      return ['status' => 200, 'body' => $task];
    });
    sl_json_out($res['status'], $res['body']);
  }
  if ($method === 'DELETE') {
    $res = sl_with_lock(function (&$db) use ($taskId) {
      $user = sl_require_auth($db);
      if (!sl_is_admin($user)) return ['status' => 403, 'body' => ['error' => 'Admin access required.']];
      $db['tasks'] = array_values(array_filter($db['tasks'], function ($t) use ($taskId) {
        return ($t['id'] ?? '') !== $taskId;
      }));
      sl_save_db($db);
      return ['status' => 200, 'body' => ['ok' => true]];
    });
    sl_json_out($res['status'], $res['body']);
  }
}

if ($route === '/api/time-logs' && $method === 'POST') {
  $res = sl_with_lock(function (&$db) use ($body) {
    $user = sl_require_auth($db);
    $websiteId = sl_clamp_str($body['websiteId'] ?? '', 128);
    $site = null;
    foreach ($db['websites'] as $w) {
      if (($w['id'] ?? '') === $websiteId) { $site = $w; break; }
    }
    if ($site === null) return ['status' => 400, 'body' => ['error' => 'Valid website is required.']];
    if (!sl_can_access_website($user, $websiteId)) {
      return ['status' => 403, 'body' => ['error' => 'Not authorized to log time on this website.']];
    }
    $durationMinutes = (int)sl_clamp_num(round((float)($body['durationMinutes'] ?? 1)), 1, 1440);
    $taskId = sl_clamp_str($body['taskId'] ?? '', 128);
    $taskIdx = -1;
    if ($taskId !== '') {
      foreach ($db['tasks'] as $idx => $t) {
        if (($t['id'] ?? '') === $taskId) { $taskIdx = $idx; break; }
      }
    }
    $now = sl_now_iso();
    $record = [
      'id' => sl_make_id('tlog'),
      'websiteId' => $site['id'],
      'websiteName' => $site['name'],
      'taskId' => $taskIdx >= 0 ? (string)$db['tasks'][$taskIdx]['id'] : '',
      'taskTitle' => $taskIdx >= 0 ? (string)$db['tasks'][$taskIdx]['title'] : '',
      'userId' => (string)$user['uid'],
      'userName' => (string)$user['displayName'],
      'workDate' => sl_ensure_date_str($body['workDate'] ?? ''),
      'durationMinutes' => $durationMinutes,
      'workCategory' => sl_clamp_str($body['workCategory'] ?? 'General Work', 60),
      'workSummary' => sl_clamp_str($body['workSummary'] ?? ('Worked on ' . $site['name']), 1000),
      'startedAt' => sl_clamp_str($body['startedAt'] ?? '', 40),
      'endedAt' => sl_clamp_str($body['endedAt'] ?? '', 40),
      'createdAt' => $now,
      'updatedAt' => $now,
    ];
    $db['timeLogs'][] = $record;
    if ($taskIdx >= 0 && ($db['tasks'][$taskIdx]['status'] ?? '') !== 'done') {
      $db['tasks'][$taskIdx]['loggedMinutes'] = sl_clamp_num(((int)$db['tasks'][$taskIdx]['loggedMinutes']) + $durationMinutes, 0, 1000000);
      $db['tasks'][$taskIdx]['updatedAt'] = $now;
    }
    sl_save_db($db);
    return ['status' => 200, 'body' => $record];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/time-logs/([^/]+)$#', $route, $m) && $method === 'DELETE') {
  $logId = urldecode($m[1]);
  $res = sl_with_lock(function (&$db) use ($logId) {
    $user = sl_require_auth($db);
    $found = null;
    foreach ($db['timeLogs'] as $l) {
      if (($l['id'] ?? '') === $logId) { $found = $l; break; }
    }
    if ($found === null) return ['status' => 404, 'body' => ['error' => 'Time log not found.']];
    if (!sl_is_admin($user) && ($found['userId'] ?? '') !== $user['uid']) {
      return ['status' => 403, 'body' => ['error' => 'Cannot delete another user’s time log.']];
    }
    $db['timeLogs'] = array_values(array_filter($db['timeLogs'], function ($l) use ($logId) {
      return ($l['id'] ?? '') !== $logId;
    }));
    sl_save_db($db);
    return ['status' => 200, 'body' => ['ok' => true]];
  });
  sl_json_out($res['status'], $res['body']);
}

// ---------------------------------------------------------------------------
// Team & Users
// ---------------------------------------------------------------------------
if ($route === '/api/users' && $method === 'POST') {
  $res = sl_with_lock(function (&$db) use ($body) {
    $actor = sl_require_auth($db);
    if (!sl_is_admin($actor)) return ['status' => 403, 'body' => ['error' => 'Admin access required.']];
    $email = sl_normalize_email(sl_clamp_str($body['email'] ?? '', 254));
    $displayName = sl_clamp_str($body['displayName'] ?? '', 100);
    $password = (string)($body['password'] ?? '');
    $role = (string)($body['role'] ?? 'website_editor');
    if ($email === '' || strpos($email, '@') === false || $displayName === '') {
      return ['status' => 400, 'body' => ['error' => 'Name and valid email are required.']];
    }
    if (strlen($password) < 6) {
      return ['status' => 400, 'body' => ['error' => 'Password must be at least 6 characters.']];
    }
    if (!in_array($role, ['admin', 'finance_manager', 'editor', 'website_editor'], true)) {
      return ['status' => 400, 'body' => ['error' => 'Invalid role selected.']];
    }
    foreach ($db['users'] as $u) {
      if (strtolower((string)($u['email'] ?? '')) === $email) {
        return ['status' => 409, 'body' => ['error' => 'A team member with this email already exists.']];
      }
    }
    $now = sl_now_iso();
    $uid = sl_make_id('usr');
    $created = [
      'id' => $uid,
      'uid' => $uid,
      'email' => $email,
      'displayName' => $displayName,
      'role' => $role,
      'assignedWebsiteIds' => $role === 'website_editor' ? sl_sanitize_id_list($body['assignedWebsiteIds'] ?? []) : [],
      'status' => 'active',
      'passwordHash' => sl_hash_password($password),
      'createdAt' => $now,
      'updatedAt' => $now,
    ];
    $db['users'][] = $created;
    sl_save_db($db);
    return ['status' => 200, 'body' => sl_public_user($created)];
  });
  sl_json_out($res['status'], $res['body']);
}

if (preg_match('#^/api/users/([^/]+)$#', $route, $m)) {
  $targetUid = urldecode($m[1]);
  if ($method === 'PATCH') {
    $res = sl_with_lock(function (&$db) use ($targetUid, $body) {
      $actor = sl_require_auth($db);
      if (!sl_is_admin($actor)) return ['status' => 403, 'body' => ['error' => 'Admin access required.']];
      $foundIdx = -1;
      foreach ($db['users'] as $idx => $u) {
        if (($u['uid'] ?? '') === $targetUid) { $foundIdx = $idx; break; }
      }
      if ($foundIdx < 0) return ['status' => 404, 'body' => ['error' => 'User not found.']];
      $target =& $db['users'][$foundIdx];
      if (($target['role'] ?? '') === 'super_admin' && ($actor['role'] ?? '') !== 'super_admin') {
        return ['status' => 403, 'body' => ['error' => 'Only Super Admin can edit another Super Admin.']];
      }
      if (!empty($body['displayName'])) $target['displayName'] = sl_clamp_str($body['displayName'], 100);
      if (isset($body['role']) && in_array($body['role'], ['super_admin', 'admin', 'finance_manager', 'editor', 'website_editor'], true)) {
        if ($body['role'] === 'super_admin' && ($actor['role'] ?? '') !== 'super_admin') {
          return ['status' => 403, 'body' => ['error' => 'Only Super Admin can grant Super Admin role.']];
        }
        $target['role'] = $body['role'];
      }
      if (isset($body['status']) && in_array($body['status'], ['active', 'suspended'], true)) {
        if (($target['uid'] ?? '') === $actor['uid'] && $body['status'] === 'suspended') {
          return ['status' => 400, 'body' => ['error' => 'You cannot suspend your own account.']];
        }
        $target['status'] = $body['status'];
      }
      if (array_key_exists('assignedWebsiteIds', $body)) {
        $target['assignedWebsiteIds'] = ($target['role'] ?? '') === 'website_editor' ? sl_sanitize_id_list($body['assignedWebsiteIds']) : [];
      }
      if (isset($body['newPassword']) && is_string($body['newPassword']) && strlen($body['newPassword']) >= 6) {
        $target['passwordHash'] = sl_hash_password($body['newPassword']);
      }
      $target['updatedAt'] = sl_now_iso();
      $out = sl_public_user($target);
      sl_save_db($db);
      return ['status' => 200, 'body' => $out];
    });
    sl_json_out($res['status'], $res['body']);
  }
  if ($method === 'DELETE') {
    $res = sl_with_lock(function (&$db) use ($targetUid) {
      $actor = sl_require_auth($db);
      if (($actor['role'] ?? '') !== 'super_admin') {
        return ['status' => 403, 'body' => ['error' => 'Only Super Admin can remove user accounts.']];
      }
      if ($targetUid === $actor['uid']) {
        return ['status' => 400, 'body' => ['error' => 'Cannot delete your own Super Admin account.']];
      }
      $db['users'] = array_values(array_filter($db['users'], function ($u) use ($targetUid) {
        return ($u['uid'] ?? '') !== $targetUid;
      }));
      sl_save_db($db);
      return ['status' => 200, 'body' => ['ok' => true]];
    });
    sl_json_out($res['status'], $res['body']);
  }
}

sl_json_out(404, ['error' => 'API endpoint not found.']);
