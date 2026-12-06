<?php
declare(strict_types=1);
require_once __DIR__ . '/_common.php';

function sanitize_portal_data(array $raw): array
{
    $clean = [];

    if (isset($raw['logs']) && is_array($raw['logs'])) {
        $logs = [];
        foreach (array_slice($raw['logs'], 0, 500) as $item) {
            if (!is_array($item)) {
                continue;
            }
            $marks = isset($item['marks']) && is_numeric($item['marks']) ? (float) $item['marks'] : 0;
            $total = isset($item['total']) && is_numeric($item['total']) && (float) $item['total'] > 0 ? (float) $item['total'] : 1;
            $logs[] = [
                'id' => isset($item['id']) && is_numeric($item['id']) ? (int) $item['id'] : (int) round(microtime(true) * 1000),
                'name' => isset($item['name']) && is_string($item['name']) ? substr($item['name'], 0, 200) : 'Untitled Paper',
                'marks' => $marks,
                'total' => $total,
                'notes' => isset($item['notes']) && is_string($item['notes']) ? substr($item['notes'], 0, 1000) : '',
                'date' => isset($item['date']) && is_string($item['date']) ? substr($item['date'], 0, 40) : '',
            ];
        }
        $clean['logs'] = $logs;
    }

    if (isset($raw['flagged']) && is_array($raw['flagged'])) {
        $flagged = [];
        foreach (array_slice($raw['flagged'], 0, 200) as $item) {
            if (!is_array($item)) {
                continue;
            }
            $code = isset($item['code']) && is_string($item['code']) ? substr($item['code'], 0, 120) : '';
            $name = isset($item['name']) && is_string($item['name']) ? substr($item['name'], 0, 200) : '';
            if ($code !== '' && $name !== '') {
                $flagged[] = ['code' => $code, 'name' => $name];
            }
        }
        $clean['flagged'] = $flagged;
    }

    if (isset($raw['topics']) && is_array($raw['topics'])) {
        $topicsOut = [];
        foreach ($raw['topics'] as $sub => $map) {
            if (!is_string($sub) || in_array($sub, ['__proto__', 'constructor', 'prototype'], true) || !is_array($map)) {
                continue;
            }
            $subMap = [];
            foreach ($map as $topic => $status) {
                if (!is_string($topic) || in_array($topic, ['__proto__', 'constructor', 'prototype'], true)) {
                    continue;
                }
                if (in_array($status, ['weak', 'mid', 'strong'], true)) {
                    $subMap[substr($topic, 0, 140)] = $status;
                }
            }
            $topicsOut[substr($sub, 0, 20)] = $subMap;
        }
        $clean['topics'] = $topicsOut;
    }

    if (isset($raw['recent_papers']) && is_array($raw['recent_papers'])) {
        $recent = [];
        foreach (array_slice($raw['recent_papers'], 0, 10) as $item) {
            if (!is_array($item)) {
                continue;
            }
            $name = isset($item['name']) && is_string($item['name']) ? substr($item['name'], 0, 200) : '';
            $path = isset($item['path']) && is_string($item['path']) ? substr($item['path'], 0, 400) : '';
            $code = isset($item['code']) && is_string($item['code']) ? substr($item['code'], 0, 120) : '';
            if ($code !== '' && $path !== '') {
                $recent[] = ['name' => $name, 'path' => $path, 'code' => $code];
            }
        }
        $clean['recent_papers'] = $recent;
    }

    if (isset($raw['goal']) && is_string($raw['goal'])) {
        $clean['goal'] = substr($raw['goal'], 0, 12);
    }

    if (isset($raw['streak']) && is_numeric($raw['streak']) && (float) $raw['streak'] >= 0) {
        $clean['streak'] = (int) floor((float) $raw['streak']);
    }

    if (isset($raw['last_active']) && is_string($raw['last_active'])) {
        $clean['last_active'] = substr($raw['last_active'], 0, 40);
    }

    if (isset($raw['study_minutes']) && is_array($raw['study_minutes'])) {
        $minutesOut = [];
        $count = 0;
        foreach ($raw['study_minutes'] as $dateKey => $val) {
            if (!is_string($dateKey) || preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateKey) !== 1) {
                continue;
            }
            if (is_numeric($val) && (float) $val >= 0) {
                $minutesOut[$dateKey] = min(1440, (int) round((float) $val));
                $count += 1;
                if ($count >= 365) {
                    break;
                }
            }
        }
        $clean['study_minutes'] = $minutesOut;
    }

    if (isset($raw['peer_data']) && is_array($raw['peer_data'])) {
        $peerOut = [];
        foreach ($raw['peer_data'] as $peerName => $logs) {
            if (!is_string($peerName) || in_array($peerName, ['__proto__', 'constructor', 'prototype'], true) || !is_array($logs)) {
                continue;
            }
            $peerLogs = [];
            foreach (array_slice($logs, 0, 200) as $item) {
                if (!is_array($item)) {
                    continue;
                }
                $marks = isset($item['marks']) && is_numeric($item['marks']) ? (float) $item['marks'] : 0;
                $total = isset($item['total']) && is_numeric($item['total']) && (float) $item['total'] > 0 ? (float) $item['total'] : 1;
                $peerLogs[] = [
                    'id' => isset($item['id']) && is_numeric($item['id']) ? (int) $item['id'] : (int) round(microtime(true) * 1000),
                    'name' => isset($item['name']) && is_string($item['name']) ? substr($item['name'], 0, 200) : '',
                    'marks' => $marks,
                    'total' => $total,
                    'notes' => isset($item['notes']) && is_string($item['notes']) ? substr($item['notes'], 0, 500) : '',
                    'date' => isset($item['date']) && is_string($item['date']) ? substr($item['date'], 0, 40) : '',
                ];
            }
            $peerOut[substr($peerName, 0, 60)] = $peerLogs;
        }
        $clean['peer_data'] = $peerOut;
    }

    return $clean;
}

$session = extract_authenticated_user();
if ($session === null) {
    send_json(401, ['error' => 'Authentication required.']);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $store = read_store_readonly();
    $data = $store['userData'][$session['userId']] ?? new stdClass();
    send_json(200, $data);
}

if ($method === 'POST') {
    $csrfCheck = verify_csrf_and_origin($session);
    if (empty($csrfCheck['ok'])) {
        send_json((int) $csrfCheck['status'], ['error' => $csrfCheck['error']]);
    }
    $body = read_json_body();
    $sanitized = sanitize_portal_data($body);
    with_store_lock(static function (array $store, callable $writeStore) use ($session, $sanitized): void {
        $store['userData'][$session['userId']] = count($sanitized) === 0 ? new stdClass() : $sanitized;
        $writeStore($store);
    });
    send_json(200, ['ok' => true]);
}

send_json(405, ['error' => 'Method not allowed.']);
