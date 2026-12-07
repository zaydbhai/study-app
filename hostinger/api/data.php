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
            $entry = [
                'id' => isset($item['id']) && is_numeric($item['id']) ? (int) $item['id'] : (int) round(microtime(true) * 1000),
                'name' => isset($item['name']) && is_string($item['name']) ? substr($item['name'], 0, 200) : 'Untitled Paper',
                'marks' => $marks,
                'total' => $total,
                'notes' => isset($item['notes']) && is_string($item['notes']) ? substr($item['notes'], 0, 1000) : '',
                'date' => isset($item['date']) && is_string($item['date']) ? substr($item['date'], 0, 40) : '',
            ];
            if (isset($item['subject']) && is_string($item['subject']) && trim($item['subject']) !== '') {
                $entry['subject'] = substr(trim($item['subject']), 0, 20);
            }
            if (isset($item['paper']) && is_string($item['paper']) && trim($item['paper']) !== '') {
                $entry['paper'] = substr(trim($item['paper']), 0, 12);
            }
            if (isset($item['grade']) && is_string($item['grade']) && trim($item['grade']) !== '') {
                $entry['grade'] = substr(trim($item['grade']), 0, 6);
            }
            if (isset($item['cutoffA']) && is_numeric($item['cutoffA']) && (float) $item['cutoffA'] >= 0) {
                $entry['cutoffA'] = (float) $item['cutoffA'];
            }
            $logs[] = $entry;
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

    if (isset($raw['completed_questions']) && is_array($raw['completed_questions'])) {
        $seenQ = [];
        $completedQ = [];
        foreach (array_slice($raw['completed_questions'], 0, 6000) as $id) {
            if (!is_string($id)) {
                continue;
            }
            $trimmedId = substr(trim($id), 0, 120);
            if ($trimmedId !== '' && !isset($seenQ[$trimmedId])) {
                $seenQ[$trimmedId] = true;
                $completedQ[] = $trimmedId;
            }
        }
        $clean['completed_questions'] = $completedQ;
    }

    if (isset($raw['review_questions']) && is_array($raw['review_questions'])) {
        $reviewQ = [];
        foreach (array_slice($raw['review_questions'], 0, 1000) as $item) {
            if (!is_array($item)) {
                continue;
            }
            $id = isset($item['id']) && is_string($item['id']) ? substr(trim($item['id']), 0, 120) : '';
            $subCode = isset($item['subject_code']) && (is_string($item['subject_code']) || is_numeric($item['subject_code']))
                ? substr((string) $item['subject_code'], 0, 20)
                : '';
            if ($id === '' || $subCode === '') {
                continue;
            }
            $entry = [
                'id' => $id,
                'subject_code' => $subCode,
            ];
            if (isset($item['paper']) && (is_string($item['paper']) || is_numeric($item['paper']))) {
                $entry['paper'] = substr((string) $item['paper'], 0, 12);
            }
            if (isset($item['paper_code']) && is_string($item['paper_code'])) {
                $entry['paper_code'] = substr($item['paper_code'], 0, 80);
            }
            if (isset($item['topic']) && is_string($item['topic'])) {
                $entry['topic'] = substr($item['topic'], 0, 140);
            }
            if (isset($item['q_image_path']) && is_string($item['q_image_path'])) {
                $entry['q_image_path'] = substr($item['q_image_path'], 0, 400);
            }
            if (isset($item['ms_image_path']) && is_string($item['ms_image_path'])) {
                $entry['ms_image_path'] = substr($item['ms_image_path'], 0, 400);
            }
            if (isset($item['answer']) && is_string($item['answer'])) {
                $entry['answer'] = substr($item['answer'], 0, 40);
            }
            if (isset($item['addedAt']) && is_string($item['addedAt'])) {
                $entry['addedAt'] = substr($item['addedAt'], 0, 40);
            }
            $reviewQ[] = $entry;
        }
        $clean['review_questions'] = $reviewQ;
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

    if (isset($raw['mistake_tags']) && is_array($raw['mistake_tags'])) {
        $validTags = ['concept_gap', 'missing_keyword', 'calculation_slip', 'misread_question'];
        $tagsOut = [];
        $tagCount = 0;
        foreach ($raw['mistake_tags'] as $qId => $val) {
            if (!is_string($qId) || in_array($qId, ['__proto__', 'constructor', 'prototype'], true) || !is_array($val)) {
                continue;
            }
            $tag = isset($val['tag']) && is_string($val['tag']) && in_array($val['tag'], $validTags, true)
                ? $val['tag']
                : '';
            $subCode = isset($val['subject_code']) && (is_string($val['subject_code']) || is_numeric($val['subject_code']))
                ? substr((string) $val['subject_code'], 0, 20)
                : '';
            if ($tag === '' || $subCode === '') {
                continue;
            }
            $entry = [
                'tag' => $tag,
                'subject_code' => $subCode,
                'updatedAt' => isset($val['updatedAt']) && is_string($val['updatedAt']) ? substr($val['updatedAt'], 0, 40) : gmdate('Y-m-d'),
            ];
            if (isset($val['topic']) && is_string($val['topic']) && trim($val['topic']) !== '') {
                $entry['topic'] = substr(trim($val['topic']), 0, 140);
            }
            $tagsOut[substr($qId, 0, 120)] = $entry;
            $tagCount++;
            if ($tagCount >= 3000) {
                break;
            }
        }
        $clean['mistake_tags'] = $tagsOut;
    }

    if (isset($raw['flashcards_progress']) && is_array($raw['flashcards_progress'])) {
        $fcOut = [];
        $fcCount = 0;
        foreach ($raw['flashcards_progress'] as $cardKey => $val) {
            if (!is_string($cardKey) || in_array($cardKey, ['__proto__', 'constructor', 'prototype'], true) || !is_array($val)) {
                continue;
            }
            $status = isset($val['status']) && is_string($val['status']) ? $val['status'] : '';
            if ($status !== 'learning' && $status !== 'mastered') {
                continue;
            }
            $fcOut[substr($cardKey, 0, 160)] = [
                'status' => $status,
                'updatedAt' => isset($val['updatedAt']) && is_string($val['updatedAt']) ? substr($val['updatedAt'], 0, 40) : gmdate('Y-m-d'),
            ];
            $fcCount++;
            if ($fcCount >= 2000) {
                break;
            }
        }
        $clean['flashcards_progress'] = $fcOut;
    }

    if (isset($raw['onboarding_completed']) && is_bool($raw['onboarding_completed'])) {
        $clean['onboarding_completed'] = $raw['onboarding_completed'];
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
