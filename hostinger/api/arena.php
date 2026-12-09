<?php
declare(strict_types=1);
require_once __DIR__ . '/_common.php';

const ARENA_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

$session = extract_authenticated_user();
if ($session === null) {
    send_json(401, ['error' => 'Authentication required.']);
}
$userId = $session['userId'];

function arena_is_sample_only(array $records): bool
{
    $count = count($records);
    if ($count === 0 || $count > 20) {
        return false;
    }
    foreach ($records as $item) {
        if (!is_array($item)) {
            return false;
        }
        $id = isset($item['id']) ? (string) $item['id'] : '';
        if (strpos($id, 'sample_') !== 0) {
            return false;
        }
    }
    return true;
}

function load_questions_for_arena_php(): array
{
    $root = get_app_root();
    $parentRoot = dirname($root);
    $parent2 = dirname($root, 2);
    $configured = trim((string) get_config_value('QUESTIONS_JSON_PATH', ''));

    $candidates = [];
    if ($configured !== '') {
        $candidates[] = ($configured[0] === '/') ? $configured : ($root . '/' . ltrim($configured, '/'));
    }

    foreach ([
        $parentRoot . '/data/questions.json',
        $parentRoot . '/questions.json',
        $parent2 . '/almeharconstruction.com/public_html/data/questions.json',
        $parent2 . '/almeharconstruction.com/public_html/questions.json',
        $root . '/resources/questions.json',
        $root . '/resources/Alevel/questions.json',
        $root . '/data/questions.json',
        $root . '/questions.json',
    ] as $path) {
        $candidates[] = $path;
    }

    foreach ([$parentRoot, $parent2] as $domainsBase) {
        $matches = @glob($domainsBase . '/*/public_html');
        if (is_array($matches)) {
            foreach ($matches as $m) {
                $candidates[] = $m . '/data/questions.json';
                $candidates[] = $m . '/questions.json';
            }
        }
    }

    foreach (get_resource_search_bases_php() as $base) {
        $candidates[] = $base . '/questions.json';
        $candidates[] = $base . '/Alevel/questions.json';
        $candidates[] = dirname($base) . '/questions.json';
        $candidates[] = dirname($base) . '/data/questions.json';
    }

    foreach (array_values(array_unique($candidates)) as $candidate) {
        if (!@is_file($candidate)) {
            continue;
        }
        $raw = @file_get_contents($candidate);
        $parsed = is_string($raw) ? json_decode($raw, true) : null;
        if (is_array($parsed) && !arena_is_sample_only($parsed)) {
            return hydrate_questions_with_mcq_answers_php($parsed);
        }
    }

    return [];
}

function arena_is_verified_mcq($q): bool
{
    if (!is_array($q)) {
        return false;
    }
    $ans = strtoupper(trim((string) ($q['answer'] ?? '')));
    if (!in_array($ans, ['A', 'B', 'C', 'D'], true)) {
        return false;
    }
    return !empty($q['q_image_path']);
}

function arena_available_subjects(array $allQuestions): array
{
    $counts = [];
    foreach ($allQuestions as $q) {
        if (!arena_is_verified_mcq($q)) {
            continue;
        }
        $code = trim((string) ($q['subject_code'] ?? ''));
        if ($code === '') {
            continue;
        }
        $counts[$code] = ($counts[$code] ?? 0) + 1;
    }
    ksort($counts, SORT_STRING);
    $out = [];
    foreach ($counts as $code => $count) {
        if ($count >= 5) {
            $out[] = ['code' => (string) $code, 'count' => $count];
        }
    }
    return $out;
}

function arena_daily_questions(array $allQuestions, string $subjectCode, string $dateKey, int $limit = 10): array
{
    $pool = [];
    foreach ($allQuestions as $q) {
        if (!arena_is_verified_mcq($q)) {
            continue;
        }
        if (trim((string) ($q['subject_code'] ?? '')) !== $subjectCode) {
            continue;
        }
        $id = (string) ($q['id'] ?? '');
        if ($id === '') {
            continue;
        }
        $pool[] = [
            'q' => $q,
            'digest' => hash('sha256', $dateKey . ':' . $subjectCode . ':' . $id),
        ];
    }
    usort($pool, static function (array $a, array $b): int {
        return strcmp($a['digest'], $b['digest']);
    });
    $sliced = array_slice($pool, 0, min($limit, count($pool)));
    $out = [];
    foreach ($sliced as $item) {
        $out[] = $item['q'];
    }
    return $out;
}

function arena_generate_invite_code(array $usedCodes): string
{
    $len = strlen(ARENA_CODE_ALPHABET);
    for ($attempt = 0; $attempt < 32; $attempt++) {
        $code = '';
        $bytes = random_bytes(6);
        for ($i = 0; $i < 6; $i++) {
            $code .= ARENA_CODE_ALPHABET[ord($bytes[$i]) % $len];
        }
        if (!isset($usedCodes[$code])) {
            return $code;
        }
    }
    return strtoupper(bin2hex(random_bytes(3)));
}

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

if ($method === 'GET') {
    $action = isset($_GET['action']) && is_string($_GET['action']) ? $_GET['action'] : 'overview';
    $dateKey = gmdate('Y-m-d');
    $allQuestions = load_questions_for_arena_php();
    $availableSubjects = arena_available_subjects($allQuestions);
    $store = read_store_readonly();
    $submissions = is_array($store['arenaSubmissions'] ?? null) ? $store['arenaSubmissions'] : [];

    if ($action === 'sprint') {
        $reqSubject = isset($_GET['subject']) && is_string($_GET['subject']) ? trim($_GET['subject']) : '9701';
        $subjectCode = count($availableSubjects) > 0 ? $availableSubjects[0]['code'] : $reqSubject;
        foreach ($availableSubjects as $s) {
            if ($s['code'] === $reqSubject) {
                $subjectCode = $reqSubject;
                break;
            }
        }

        $dailyRaw = $subjectCode !== '' ? arena_daily_questions($allQuestions, $subjectCode, $dateKey, 10) : [];
        $existing = null;
        foreach ($submissions as $sub) {
            if (!is_array($sub)) {
                continue;
            }
            if (($sub['userId'] ?? '') === $userId && ($sub['dateKey'] ?? '') === $dateKey && ($sub['subjectCode'] ?? '') === $subjectCode) {
                $existing = $sub;
                break;
            }
        }

        $completedToday = $existing !== null;
        $questionsOut = [];
        foreach ($dailyRaw as $q) {
            $qid = (string) ($q['id'] ?? '');
            $item = [
                'id' => $qid,
                'subject_code' => (string) ($q['subject_code'] ?? ''),
                'paper_code' => isset($q['paper_code']) ? (string) $q['paper_code'] : null,
                'topic' => isset($q['topic']) ? (string) $q['topic'] : null,
                'q_image_path' => isset($q['q_image_path']) ? (string) $q['q_image_path'] : null,
            ];
            if ($completedToday && is_array($existing)) {
                $correctAnswer = strtoupper(trim((string) ($q['answer'] ?? '')));
                $userAnswer = strtoupper(trim((string) ($existing['answers'][$qid] ?? '')));
                $item['ms_image_path'] = isset($q['ms_image_path']) ? (string) $q['ms_image_path'] : null;
                $item['correctAnswer'] = $correctAnswer;
                $item['userAnswer'] = $userAnswer !== '' ? $userAnswer : null;
                $item['isCorrect'] = ($userAnswer !== '' && $userAnswer === $correctAnswer);
            }
            $questionsOut[] = $item;
        }

        send_json(200, [
            'dateKey' => $dateKey,
            'subjectCode' => $subjectCode,
            'availableSubjects' => $availableSubjects,
            'completedToday' => $completedToday,
            'submission' => $completedToday ? [
                'id' => $existing['id'] ?? '',
                'correct' => (int) ($existing['correct'] ?? 0),
                'total' => (int) ($existing['total'] ?? 0),
                'elapsedSec' => (int) ($existing['elapsedSec'] ?? 0),
                'submittedAt' => (string) ($existing['submittedAt'] ?? ''),
            ] : null,
            'questions' => $questionsOut,
        ]);
    }

    // Overview & Leaderboard
    $subjectFilter = isset($_GET['subject']) && is_string($_GET['subject']) && trim($_GET['subject']) !== '' ? trim($_GET['subject']) : 'all';
    $circleIdParam = isset($_GET['circleId']) && is_string($_GET['circleId']) && trim($_GET['circleId']) !== '' ? trim($_GET['circleId']) : 'global';

    $todayStatus = [];
    foreach ($availableSubjects as $subj) {
        $code = $subj['code'];
        $foundSub = null;
        foreach ($submissions as $sub) {
            if (!is_array($sub)) {
                continue;
            }
            if (($sub['userId'] ?? '') === $userId && ($sub['dateKey'] ?? '') === $dateKey && ($sub['subjectCode'] ?? '') === $code) {
                $foundSub = $sub;
                break;
            }
        }
        $todayStatus[$code] = $foundSub !== null
            ? ['done' => true, 'correct' => (int) ($foundSub['correct'] ?? 0), 'total' => (int) ($foundSub['total'] ?? 0)]
            : ['done' => false, 'correct' => 0, 'total' => 0];
    }

    $allCircles = is_array($store['studyCircles'] ?? null) ? $store['studyCircles'] : [];
    $userCircles = [];
    foreach ($allCircles as $c) {
        if (!is_array($c)) {
            continue;
        }
        $members = is_array($c['memberIds'] ?? null) ? $c['memberIds'] : [];
        if (in_array($userId, $members, true)) {
            $userCircles[] = $c;
        }
    }
    usort($userCircles, static function (array $a, array $b): int {
        return strcmp((string) ($a['createdAt'] ?? ''), (string) ($b['createdAt'] ?? ''));
    });

    $scopedMembers = null;
    $activeCircleId = 'global';
    if ($circleIdParam !== '' && $circleIdParam !== 'global') {
        $targetCircle = $allCircles[$circleIdParam] ?? null;
        $targetMembers = is_array($targetCircle['memberIds'] ?? null) ? $targetCircle['memberIds'] : [];
        if (!is_array($targetCircle) || !in_array($userId, $targetMembers, true)) {
            send_json(403, ['error' => 'You do not have access to this study circle.']);
        }
        $activeCircleId = (string) ($targetCircle['id'] ?? $circleIdParam);
        $scopedMembers = [];
        foreach ($targetMembers as $mId) {
            if (is_string($mId)) {
                $scopedMembers[$mId] = true;
            }
        }
    }

    $accounts = is_array($store['accountsById'] ?? null) ? $store['accountsById'] : [];
    $statsMap = [];
    if ($scopedMembers !== null) {
        foreach (array_keys($scopedMembers) as $mId) {
            $statsMap[$mId] = [
                'sprintsCompleted' => 0,
                'totalCorrect' => 0,
                'totalQuestions' => 0,
                'totalSeconds' => 0,
                'lastSprintDate' => '',
            ];
        }
    }

    foreach ($submissions as $sub) {
        if (!is_array($sub)) {
            continue;
        }
        if ($subjectFilter !== 'all' && ($sub['subjectCode'] ?? '') !== $subjectFilter) {
            continue;
        }
        $subUid = (string) ($sub['userId'] ?? '');
        if ($scopedMembers !== null && !isset($scopedMembers[$subUid])) {
            continue;
        }
        $acc = $accounts[$subUid] ?? null;
        if (!is_array($acc) || ($acc['emailVerified'] ?? false) !== true) {
            continue;
        }
        if (!isset($statsMap[$subUid])) {
            $statsMap[$subUid] = [
                'sprintsCompleted' => 0,
                'totalCorrect' => 0,
                'totalQuestions' => 0,
                'totalSeconds' => 0,
                'lastSprintDate' => '',
            ];
        }
        $statsMap[$subUid]['sprintsCompleted'] += 1;
        $statsMap[$subUid]['totalCorrect'] += (int) ($sub['correct'] ?? 0);
        $statsMap[$subUid]['totalQuestions'] += (int) ($sub['total'] ?? 0);
        $statsMap[$subUid]['totalSeconds'] += (int) ($sub['elapsedSec'] ?? 0);
        $subDate = (string) ($sub['dateKey'] ?? '');
        if ($subDate > $statsMap[$subUid]['lastSprintDate']) {
            $statsMap[$subUid]['lastSprintDate'] = $subDate;
        }
    }

    $rawRows = [];
    foreach ($statsMap as $uid => $st) {
        $acc = $accounts[$uid] ?? null;
        if (!is_array($acc) || ($acc['emailVerified'] ?? false) !== true) {
            continue;
        }
        $acc = is_array($acc) ? $acc : [];
        $accuracy = $st['totalQuestions'] > 0 ? (int) round(($st['totalCorrect'] / $st['totalQuestions']) * 100) : 0;
        $avgSeconds = $st['sprintsCompleted'] > 0 ? (int) round($st['totalSeconds'] / $st['sprintsCompleted']) : 0;
        $rawRows[] = [
            'userId' => (string) $uid,
            'name' => (string) ($acc['name'] ?? 'Student'),
            'sprintsCompleted' => $st['sprintsCompleted'],
            'totalCorrect' => $st['totalCorrect'],
            'totalQuestions' => $st['totalQuestions'],
            'accuracy' => $accuracy,
            'avgSeconds' => $avgSeconds,
            'lastSprintDate' => $st['lastSprintDate'],
            'isSelf' => ($uid === $userId),
        ];
    }

    usort($rawRows, static function (array $a, array $b): int {
        if ($b['totalCorrect'] !== $a['totalCorrect']) {
            return $b['totalCorrect'] - $a['totalCorrect'];
        }
        if ($b['accuracy'] !== $a['accuracy']) {
            return $b['accuracy'] - $a['accuracy'];
        }
        if ($b['sprintsCompleted'] !== $a['sprintsCompleted']) {
            return $b['sprintsCompleted'] - $a['sprintsCompleted'];
        }
        if ($a['avgSeconds'] !== $b['avgSeconds']) {
            if ($a['avgSeconds'] === 0) {
                return 1;
            }
            if ($b['avgSeconds'] === 0) {
                return -1;
            }
            return $a['avgSeconds'] - $b['avgSeconds'];
        }
        return strcasecmp($a['name'], $b['name']);
    });

    $rankedAll = [];
    $selfEntry = null;
    foreach ($rawRows as $idx => $row) {
        $row['rank'] = $idx + 1;
        $rankedAll[] = $row;
        if ($row['isSelf']) {
            $selfEntry = $row;
        }
    }

    $leaderboard = $rankedAll;
    if ($activeCircleId === 'global' && count($rankedAll) > 25) {
        $leaderboard = array_slice($rankedAll, 0, 25);
        if ($selfEntry !== null && $selfEntry['rank'] > 25) {
            $leaderboard[] = $selfEntry;
        }
    }

    $circlesOut = [];
    foreach ($userCircles as $c) {
        $members = is_array($c['memberIds'] ?? null) ? $c['memberIds'] : [];
        $circlesOut[] = [
            'id' => (string) ($c['id'] ?? ''),
            'name' => (string) ($c['name'] ?? 'Study Circle'),
            'code' => (string) ($c['code'] ?? ''),
            'memberCount' => count($members),
            'isOwner' => (($c['ownerId'] ?? '') === $userId),
        ];
    }

    send_json(200, [
        'ok' => true,
        'dateKey' => $dateKey,
        'availableSubjects' => $availableSubjects,
        'todayStatus' => count($todayStatus) > 0 ? $todayStatus : new stdClass(),
        'circles' => $circlesOut,
        'activeCircleId' => $activeCircleId,
        'leaderboard' => $leaderboard,
        'selfRank' => $selfEntry !== null ? $selfEntry['rank'] : null,
    ]);
}

if ($method === 'POST') {
    $csrf = verify_csrf_and_origin($session);
    if (!$csrf['ok']) {
        send_json((int) $csrf['status'], ['error' => $csrf['error']]);
    }

    $body = read_json_body();
    $action = isset($body['action']) && is_string($body['action']) ? $body['action'] : '';

    if ($action === 'submit_sprint') {
        $subjectCode = isset($body['subjectCode']) && is_string($body['subjectCode']) ? substr(trim($body['subjectCode']), 0, 20) : '';
        if ($subjectCode === '') {
            send_json(400, ['error' => 'Missing subject code.']);
        }
        $dateKey = gmdate('Y-m-d');
        $allQuestions = load_questions_for_arena_php();
        $dailyRaw = arena_daily_questions($allQuestions, $subjectCode, $dateKey, 10);
        if (count($dailyRaw) === 0) {
            send_json(400, ['error' => 'No verified Paper 1 MCQ sprint available for this subject.']);
        }

        $rawAnswers = isset($body['answers']) && is_array($body['answers']) ? $body['answers'] : [];
        $cleanAnswers = [];
        $correctCount = 0;
        $breakdown = [];
        $questionIds = [];

        foreach ($dailyRaw as $q) {
            $qid = (string) ($q['id'] ?? '');
            $questionIds[] = $qid;
            $correctAnswer = strtoupper(trim((string) ($q['answer'] ?? '')));
            $rawChoice = isset($rawAnswers[$qid]) && is_string($rawAnswers[$qid]) ? strtoupper(trim($rawAnswers[$qid])) : '';
            $userAnswer = in_array($rawChoice, ['A', 'B', 'C', 'D'], true) ? $rawChoice : '';
            if ($userAnswer !== '') {
                $cleanAnswers[$qid] = $userAnswer;
            }
            $isCorrect = ($userAnswer !== '' && $userAnswer === $correctAnswer);
            if ($isCorrect) {
                $correctCount += 1;
            }
            $breakdown[] = [
                'id' => $qid,
                'userAnswer' => $userAnswer !== '' ? $userAnswer : null,
                'correctAnswer' => $correctAnswer,
                'isCorrect' => $isCorrect,
                'ms_image_path' => isset($q['ms_image_path']) ? (string) $q['ms_image_path'] : null,
            ];
        }

        $elapsedRaw = isset($body['elapsedSec']) && is_numeric($body['elapsedSec']) ? (float) $body['elapsedSec'] : 60;
        $elapsedSec = max(1, min(3600, (int) round($elapsedRaw)));

        $result = with_store_lock(static function (array $store, callable $writeStore) use (
            $userId,
            $dateKey,
            $subjectCode,
            $correctCount,
            $dailyRaw,
            $elapsedSec,
            $questionIds,
            $cleanAnswers
        ): array {
            $subs = is_array($store['arenaSubmissions'] ?? null) ? $store['arenaSubmissions'] : [];
            foreach ($subs as $sub) {
                if (!is_array($sub)) {
                    continue;
                }
                if (($sub['userId'] ?? '') === $userId && ($sub['dateKey'] ?? '') === $dateKey && ($sub['subjectCode'] ?? '') === $subjectCode) {
                    return ['ok' => false, 'status' => 409, 'error' => "You already completed today's {$subjectCode} ranked sprint."];
                }
            }

            $record = [
                'id' => 'spr_' . generate_uuid_v4(),
                'dateKey' => $dateKey,
                'subjectCode' => $subjectCode,
                'userId' => $userId,
                'correct' => $correctCount,
                'total' => count($dailyRaw),
                'elapsedSec' => $elapsedSec,
                'questionIds' => $questionIds,
                'answers' => count($cleanAnswers) > 0 ? $cleanAnswers : new stdClass(),
                'submittedAt' => gmdate('c'),
            ];

            $subs[] = $record;
            if (count($subs) > 10000) {
                $subs = array_slice($subs, -10000);
            }
            $store['arenaSubmissions'] = $subs;
            $writeStore($store);

            return [
                'ok' => true,
                'submission' => [
                    'id' => $record['id'],
                    'dateKey' => $record['dateKey'],
                    'subjectCode' => $record['subjectCode'],
                    'correct' => $record['correct'],
                    'total' => $record['total'],
                    'elapsedSec' => $record['elapsedSec'],
                    'submittedAt' => $record['submittedAt'],
                ],
            ];
        });

        if (!$result['ok']) {
            send_json((int) $result['status'], ['error' => $result['error']]);
        }
        send_json(200, ['ok' => true, 'submission' => $result['submission'], 'breakdown' => $breakdown]);
    }

    if ($action === 'create_circle') {
        $rawName = isset($body['name']) && is_string($body['name']) ? $body['name'] : '';
        $name = trim(preg_replace('/\s+/', ' ', $rawName) ?? '');
        if (strlen($name) < 2 || strlen($name) > 40) {
            send_json(400, ['error' => 'Circle name must be between 2 and 40 characters.']);
        }

        $result = with_store_lock(static function (array $store, callable $writeStore) use ($userId, $name): array {
            $circles = is_array($store['studyCircles'] ?? null) ? $store['studyCircles'] : [];
            $joined = 0;
            $usedCodes = [];
            foreach ($circles as $c) {
                if (!is_array($c)) {
                    continue;
                }
                if (!empty($c['code'])) {
                    $usedCodes[strtoupper((string) $c['code'])] = true;
                }
                $members = is_array($c['memberIds'] ?? null) ? $c['memberIds'] : [];
                if (in_array($userId, $members, true)) {
                    $joined++;
                }
            }
            if ($joined >= 15) {
                return ['ok' => false, 'status' => 400, 'error' => 'You can belong to at most 15 study circles at once.'];
            }

            $code = arena_generate_invite_code($usedCodes);
            $id = 'cir_' . generate_uuid_v4();
            $circles[$id] = [
                'id' => $id,
                'name' => $name,
                'code' => $code,
                'ownerId' => $userId,
                'memberIds' => [$userId],
                'createdAt' => gmdate('c'),
            ];
            $store['studyCircles'] = $circles;
            $writeStore($store);

            return [
                'ok' => true,
                'circle' => [
                    'id' => $id,
                    'name' => $name,
                    'code' => $code,
                    'memberCount' => 1,
                    'isOwner' => true,
                ],
            ];
        });

        if (!$result['ok']) {
            send_json((int) $result['status'], ['error' => $result['error']]);
        }
        send_json(200, $result);
    }

    if ($action === 'join_circle') {
        $rawCode = isset($body['code']) && is_string($body['code']) ? $body['code'] : '';
        $code = preg_replace('/[^A-Z0-9]/', '', strtoupper(trim($rawCode))) ?? '';
        if (strlen($code) < 4 || strlen($code) > 12) {
            send_json(400, ['error' => 'Enter a valid invite code.']);
        }

        $result = with_store_lock(static function (array $store, callable $writeStore) use ($userId, $code): array {
            $circles = is_array($store['studyCircles'] ?? null) ? $store['studyCircles'] : [];
            $targetId = null;
            $joined = 0;
            foreach ($circles as $cid => $c) {
                if (!is_array($c)) {
                    continue;
                }
                $members = is_array($c['memberIds'] ?? null) ? $c['memberIds'] : [];
                if (in_array($userId, $members, true)) {
                    $joined++;
                }
                if (strtoupper((string) ($c['code'] ?? '')) === $code) {
                    $targetId = (string) $cid;
                }
            }
            if ($targetId === null) {
                return ['ok' => false, 'status' => 404, 'error' => 'No study circle matches that invite code.'];
            }

            $target = $circles[$targetId];
            $members = is_array($target['memberIds'] ?? null) ? $target['memberIds'] : [];
            if (!in_array($userId, $members, true)) {
                if ($joined >= 15) {
                    return ['ok' => false, 'status' => 400, 'error' => 'You can belong to at most 15 study circles at once.'];
                }
                if (count($members) >= 60) {
                    return ['ok' => false, 'status' => 400, 'error' => 'This study circle is full (60 members max).'];
                }
                $members[] = $userId;
                $target['memberIds'] = $members;
                $circles[$targetId] = $target;
                $store['studyCircles'] = $circles;
                $writeStore($store);
            }

            return [
                'ok' => true,
                'circle' => [
                    'id' => (string) ($target['id'] ?? $targetId),
                    'name' => (string) ($target['name'] ?? 'Study Circle'),
                    'code' => (string) ($target['code'] ?? $code),
                    'memberCount' => count($members),
                    'isOwner' => (($target['ownerId'] ?? '') === $userId),
                ],
            ];
        });

        if (!$result['ok']) {
            send_json((int) $result['status'], ['error' => $result['error']]);
        }
        send_json(200, $result);
    }

    if ($action === 'leave_circle') {
        $circleId = isset($body['circleId']) && is_string($body['circleId']) ? trim($body['circleId']) : '';
        if ($circleId === '') {
            send_json(400, ['error' => 'Missing circle ID.']);
        }

        $result = with_store_lock(static function (array $store, callable $writeStore) use ($userId, $circleId): array {
            $circles = is_array($store['studyCircles'] ?? null) ? $store['studyCircles'] : [];
            $target = $circles[$circleId] ?? null;
            $members = is_array($target['memberIds'] ?? null) ? $target['memberIds'] : [];
            if (!is_array($target) || !in_array($userId, $members, true)) {
                return ['ok' => false, 'status' => 404, 'error' => 'Study circle not found.'];
            }

            $remaining = array_values(array_filter($members, static function ($m) use ($userId): bool {
                return $m !== $userId;
            }));

            if (count($remaining) === 0) {
                unset($circles[$circleId]);
            } else {
                $target['memberIds'] = $remaining;
                if (($target['ownerId'] ?? '') === $userId) {
                    $target['ownerId'] = $remaining[0];
                }
                $circles[$circleId] = $target;
            }
            $store['studyCircles'] = $circles;
            $writeStore($store);
            return ['ok' => true];
        });

        if (!$result['ok']) {
            send_json((int) $result['status'], ['error' => $result['error']]);
        }
        send_json(200, $result);
    }

    send_json(400, ['error' => 'Unknown arena action.']);
}

send_json(405, ['error' => 'Method not allowed.']);
