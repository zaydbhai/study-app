<?php
declare(strict_types=1);
require_once __DIR__ . '/_common.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    send_json(405, ['error' => 'Method not allowed.']);
}

$session = extract_authenticated_user();
if ($session === null) {
    send_json(401, ['error' => 'Authentication required.']);
}

const PAPERS_CACHE_TTL_SEC = 300;

function parse_paper_item_php(string $relFromAlevel, string $fileName): array
{
    $relSlash = ltrim(str_replace('\\', '/', $relFromAlevel), '/');
    $fullPath = 'resources/Alevel/' . $relSlash;
    $lowerPath = strtolower($fullPath);

    $sessionMap = ['m' => 'Spring', 's' => 'Summer', 'w' => 'Winter'];
    $docTypeMap = [
        'qp' => ['category' => 'Question Papers', 'label' => 'Question Paper'],
        'ms' => ['category' => 'Mark Schemes', 'label' => 'Mark Scheme'],
        'er' => ['category' => 'Examiner Reports', 'label' => 'Examiner Report'],
        'gt' => ['category' => 'Grade Thresholds', 'label' => 'Grade Thresholds'],
        'in' => ['category' => 'Other Documents', 'label' => 'Insert'],
        'ci' => ['category' => 'Other Documents', 'label' => 'Confidential Instructions'],
        'tn' => ['category' => 'Other Documents', 'label' => 'Teacher Notes'],
        'sf' => ['category' => 'Other Documents', 'label' => 'Source Files'],
    ];

    $subject = '';
    $year = '';
    $sess = '';
    $sessChar = '';
    $yrShort = '';
    $paper = '';
    $variant = '';
    $category = '';
    $typeLabel = '';

    if (preg_match('/(9701|9702|9709|9608|9618)[_-]([smw])(\d{2})[_-]([a-z]{2})(?:[_-](\d)(\d))?/i', $fileName, $m) === 1) {
        $subject = $m[1];
        $sessChar = strtolower($m[2]);
        $sess = $sessionMap[$sessChar] ?? '';
        $yrShort = $m[3];
        $year = '20' . $yrShort;
        $typeCode = strtolower($m[4]);
        if (isset($docTypeMap[$typeCode])) {
            $category = $docTypeMap[$typeCode]['category'];
            $typeLabel = $docTypeMap[$typeCode]['label'];
        } else {
            $category = 'Other Documents';
            $typeLabel = strtoupper($typeCode);
        }
        if (!empty($m[5]) && !empty($m[6])) {
            $paper = $m[5];
            $variant = $m[6];
        }
    }

    if ($subject === '') {
        if (preg_match('/\b(9701|9702|9709|9608|9618)\b/', $relSlash, $sm) === 1) {
            $subject = $sm[1];
        } elseif (strpos($lowerPath, 'chem') !== false) {
            $subject = '9701';
        } elseif (strpos($lowerPath, 'phys') !== false) {
            $subject = '9702';
        } elseif (strpos($lowerPath, 'math') !== false) {
            $subject = '9709';
        } elseif (strpos($lowerPath, 'computer') !== false || strpos($lowerPath, '9608') !== false) {
            $subject = '9608';
        } else {
            $subject = 'other';
        }
    }

    if ($year === '' && preg_match('/\b(201\d|202\d)\b/', $relSlash, $ym) === 1) {
        $year = $ym[1];
        $yrShort = substr($year, 2);
    }

    if ($sess === '') {
        if (preg_match('/\b(spring|feb|mar|march)\b/i', $relSlash) === 1) {
            $sess = 'Spring';
            $sessChar = 'm';
        } elseif (preg_match('/\b(summer|may|jun|june)\b/i', $relSlash) === 1) {
            $sess = 'Summer';
            $sessChar = 's';
        } elseif (preg_match('/\b(winter|oct|nov|november)\b/i', $relSlash) === 1) {
            $sess = 'Winter';
            $sessChar = 'w';
        }
    }

    if ($category === '') {
        if (strpos($lowerPath, 'mark_scheme') !== false || strpos($lowerPath, 'mark scheme') !== false || preg_match('/[_-]ms\b/i', $fileName) === 1) {
            $category = 'Mark Schemes';
            $typeLabel = 'Mark Scheme';
        } elseif (strpos($lowerPath, 'examiner') !== false || preg_match('/[_-]er\b/i', $fileName) === 1) {
            $category = 'Examiner Reports';
            $typeLabel = 'Examiner Report';
        } elseif (strpos($lowerPath, 'threshold') !== false || preg_match('/[_-]gt\b/i', $fileName) === 1) {
            $category = 'Grade Thresholds';
            $typeLabel = 'Grade Thresholds';
        } elseif (strpos($lowerPath, 'question paper') !== false || preg_match('/[_-]qp\b/i', $fileName) === 1) {
            $category = 'Question Papers';
            $typeLabel = 'Question Paper';
        } elseif (strpos($lowerPath, 'past papers') !== false) {
            $category = 'Question Papers';
            $typeLabel = 'Past Paper';
        } else {
            $category = 'Other Documents';
            $typeLabel = 'Document';
        }
    }

    if ($paper === '' || $variant === '') {
        $noExt = preg_replace('/\.pdf$/i', '', $fileName);
        if (preg_match('/(?:paper\s*|[_-])(\d)(\d)(?:\D|$)/i', (string) $noExt, $pm) === 1) {
            $paper = $pm[1];
            $variant = $pm[2];
        }
    }

    if ($paper !== '' && $variant !== '' && $year !== '' && $sess !== '') {
        $name = "Paper {$paper}{$variant} - {$typeLabel} ({$year} {$sess})";
    } elseif ($category === 'Grade Thresholds' && $year !== '' && $sess !== '') {
        $name = "Grade Thresholds ({$year} {$sess})";
    } else {
        $cleanBase = trim((string) preg_replace('/[_-]+/', ' ', (string) preg_replace('/\.pdf$/i', '', $fileName)));
        $name = ($year !== '' && $sess !== '') ? "{$cleanBase} ({$year} {$sess})" : $cleanBase;
    }

    $vCode = ($subject !== 'other' && $sessChar !== '' && $yrShort !== '' && $paper !== '' && $variant !== '')
        ? "{$subject}_{$sessChar}{$yrShort}_ms_{$paper}{$variant}"
        : (string) preg_replace('/\.pdf$/i', '', $fileName);

    return [
        'code' => $fileName,
        'name' => $name,
        'subject' => $subject,
        'year' => $year,
        'session' => $sess,
        'paper' => $paper,
        'variant' => $variant,
        'category' => $category,
        'fullPath' => $fullPath,
        'vCode' => $vCode,
        'isP1' => $paper === '1',
        'isChemOrPhys' => ($subject === '9701' || $subject === '9702'),
    ];
}

function scan_past_papers_index_php(bool $forceRefresh = false): array
{
    $roots = get_alevel_resource_dirs_php();
    if (count($roots) === 0) {
        return ['papers' => [], 'sourceFound' => false];
    }

    $cacheFile = get_store_dir() . '/papers-index.json';
    $rootSig = implode('|', $roots);

    if (!$forceRefresh && is_file($cacheFile)) {
        $rawCache = @file_get_contents($cacheFile);
        $decoded = is_string($rawCache) ? json_decode($rawCache, true) : null;
        if (
            is_array($decoded)
            && ($decoded['rootSig'] ?? '') === $rootSig
            && (time() - (int) ($decoded['generatedAt'] ?? 0)) < PAPERS_CACHE_TTL_SEC
            && isset($decoded['papers'])
            && is_array($decoded['papers'])
        ) {
            return ['papers' => $decoded['papers'], 'sourceFound' => true];
        }
    }

    $seenPaths = [];
    $collected = [];
    $maxEntries = 25000;

    foreach ($roots as $baseRoot) {
        $basePrefix = rtrim($baseRoot, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;
        try {
            $dirIter = new RecursiveDirectoryIterator($baseRoot, FilesystemIterator::SKIP_DOTS);
            $filterIter = new RecursiveCallbackFilterIterator($dirIter, static function ($current, $key, $iterator) use ($baseRoot) {
                $name = $current->getFilename();
                if ($name === '' || $name[0] === '.' || $current->isLink()) {
                    return false;
                }
                if ($iterator->hasChildren()) {
                    $parentDir = dirname($current->getPathname());
                    if ($parentDir === $baseRoot) {
                        $lower = strtolower($name);
                        if ($lower === 'questions' || $lower === 'alevel notes') {
                            return false;
                        }
                    }
                    return true;
                }
                return strtolower((string) pathinfo($name, PATHINFO_EXTENSION)) === 'pdf';
            });
            $iter = new RecursiveIteratorIterator($filterIter, RecursiveIteratorIterator::LEAVES_ONLY);
            $iter->setMaxDepth(8);

            foreach ($iter as $fileInfo) {
                if (count($collected) >= $maxEntries) {
                    break 2;
                }
                $realFile = $fileInfo->getRealPath();
                if ($realFile === false || strpos($realFile, $basePrefix) !== 0) {
                    continue;
                }
                $rel = str_replace('\\', '/', substr($realFile, strlen($basePrefix)));
                if ($rel === '' || strpos($rel, '..') !== false || isset($seenPaths[$rel])) {
                    continue;
                }
                $seenPaths[$rel] = true;
                $collected[] = parse_paper_item_php($rel, $fileInfo->getFilename());
            }
        } catch (Throwable $e) {
            continue;
        }
    }

    $sessionOrder = ['Winter' => 3, 'Summer' => 2, 'Spring' => 1, '' => 0];
    $catOrder = [
        'Question Papers' => 1,
        'Mark Schemes' => 2,
        'Examiner Reports' => 3,
        'Grade Thresholds' => 4,
        'Other Documents' => 5,
    ];

    usort($collected, static function (array $a, array $b) use ($sessionOrder, $catOrder): int {
        $yDiff = ((int) ($b['year'] ?: 0)) - ((int) ($a['year'] ?: 0));
        if ($yDiff !== 0) return $yDiff;
        $sDiff = ($sessionOrder[$b['session']] ?? 0) - ($sessionOrder[$a['session']] ?? 0);
        if ($sDiff !== 0) return $sDiff;
        $subCmp = strcmp((string) $a['subject'], (string) $b['subject']);
        if ($subCmp !== 0) return $subCmp;
        $cDiff = ($catOrder[$a['category']] ?? 9) - ($catOrder[$b['category']] ?? 9);
        if ($cDiff !== 0) return $cDiff;
        $pDiff = ((int) ($a['paper'] ?: 99)) - ((int) ($b['paper'] ?: 99));
        if ($pDiff !== 0) return $pDiff;
        $vDiff = ((int) ($a['variant'] ?: 99)) - ((int) ($b['variant'] ?: 99));
        if ($vDiff !== 0) return $vDiff;
        return strcmp((string) $a['code'], (string) $b['code']);
    });

    @file_put_contents(
        $cacheFile,
        json_encode(['generatedAt' => time(), 'rootSig' => $rootSig, 'papers' => $collected], JSON_UNESCAPED_SLASHES),
        LOCK_EX
    );

    return ['papers' => $collected, 'sourceFound' => true];
}

$subject = isset($_GET['subject']) && is_string($_GET['subject']) ? $_GET['subject'] : 'all';
$year = isset($_GET['year']) && is_string($_GET['year']) ? $_GET['year'] : 'all';
$sessFilter = isset($_GET['session']) && is_string($_GET['session']) ? $_GET['session'] : 'all';
$variant = isset($_GET['variant']) && is_string($_GET['variant']) ? $_GET['variant'] : 'all';
$category = isset($_GET['category']) && is_string($_GET['category']) ? $_GET['category'] : 'all';
$q = isset($_GET['q']) && is_string($_GET['q']) ? strtolower(trim($_GET['q'])) : '';
$refresh = ($_GET['refresh'] ?? '') === '1';
$random = ($_GET['random'] ?? '') === '1';
$offset = max(0, (int) ($_GET['offset'] ?? 0));
$limit = min(200, max(1, (int) ($_GET['limit'] ?? 60)));

$scan = scan_past_papers_index_php($refresh);
$allPapers = $scan['papers'];

$subjectsSet = [];
$yearsSet = [];
$sessionsSet = [];
$variantsSet = [];
$categoriesSet = [];
foreach ($allPapers as $p) {
    if (!empty($p['subject'])) $subjectsSet[$p['subject']] = true;
    if (!empty($p['year'])) $yearsSet[$p['year']] = true;
    if (!empty($p['session'])) $sessionsSet[$p['session']] = true;
    if (!empty($p['variant'])) $variantsSet[$p['variant']] = true;
    if (!empty($p['category'])) $categoriesSet[$p['category']] = true;
}

$subjects = array_keys($subjectsSet);
sort($subjects);
$years = array_keys($yearsSet);
usort($years, static function (string $a, string $b): int {
    return (int) $b - (int) $a;
});
$sessions = array_values(array_filter(['Spring', 'Summer', 'Winter'], static function ($s) use ($sessionsSet): bool {
    return isset($sessionsSet[$s]);
}));
$variants = array_keys($variantsSet);
sort($variants);
$categories = array_values(array_filter([
    'Question Papers',
    'Mark Schemes',
    'Examiner Reports',
    'Grade Thresholds',
    'Other Documents',
], static function ($c) use ($categoriesSet): bool {
    return isset($categoriesSet[$c]);
}));

$matched = array_values(array_filter($allPapers, static function (array $p) use ($subject, $year, $sessFilter, $variant, $category, $q): bool {
    if ($subject !== 'all' && $p['subject'] !== $subject) return false;
    if ($year !== 'all' && $p['year'] !== $year) return false;
    if ($sessFilter !== 'all' && $p['session'] !== $sessFilter) return false;
    if ($variant !== 'all' && $p['variant'] !== $variant) return false;
    if ($category !== 'all' && $p['category'] !== $category) return false;
    if ($q !== '') {
        $haystack = strtolower($p['name'] . ' ' . $p['code'] . ' ' . $p['fullPath']);
        if (strpos($haystack, $q) === false) return false;
    }
    return true;
}));

$facets = [
    'subjects' => $subjects,
    'years' => $years,
    'sessions' => $sessions,
    'variants' => $variants,
    'categories' => $categories,
];

if ($random) {
    $pool = count($matched) > 0 ? $matched : $allPapers;
    $picked = count($pool) > 0 ? $pool[random_int(0, count($pool) - 1)] : null;
    send_json(200, [
        'sourceFound' => $scan['sourceFound'],
        'totalIndexed' => count($allPapers),
        'totalMatched' => count($pool),
        'randomPaper' => $picked,
        'papers' => $picked !== null ? [$picked] : [],
        'facets' => $facets,
    ]);
}

send_json(200, [
    'sourceFound' => $scan['sourceFound'],
    'totalIndexed' => count($allPapers),
    'totalMatched' => count($matched),
    'papers' => array_slice($matched, $offset, $limit),
    'facets' => $facets,
]);
