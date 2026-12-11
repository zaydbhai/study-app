import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ExternalLink,
  Layers,
  List,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
} from 'lucide-react';
import { SUBJECT_CATALOG } from '../../data/subjects';
import { OPEN_FLASHCARD_DECKS } from '../../data/openStudyTopics';
import type { FlashcardProgressEntry, StudyLevel } from '../../types/portal';
import { apiFetch } from '../../utils/api';

interface OpenFlashcard {
  id: string;
  term: string;
  summary: string;
  description: string;
  url: string;
  thumbnailUrl?: string;
  source: string;
}

interface FlashcardsTabProps {
  defaultSubjectCode?: string;
  studyLevel?: StudyLevel;
  onChangeStudyLevel?: (level: StudyLevel) => void;
  progressMap: Record<string, FlashcardProgressEntry>;
  onSetProgress: (cardId: string, status: 'learning' | 'mastered') => void;
  onNotify: (msg: string, soundKind?: 'success' | 'timer') => void;
}

export const FlashcardsTab: React.FC<FlashcardsTabProps> = ({
  defaultSubjectCode,
  studyLevel = 'ALL',
  onChangeStudyLevel,
  progressMap,
  onSetProgress,
  onNotify,
}) => {
  const initialSub =
    defaultSubjectCode && OPEN_FLASHCARD_DECKS.some((d) => d.subjectCode === defaultSubjectCode)
      ? defaultSubjectCode
      : '9701';

  const [subject, setSubject] = useState(initialSub);
  const [includeMathMechanics, setIncludeMathMechanics] = useState(false);

  const subjectDecks = useMemo(() => {
    const allForSub = OPEN_FLASHCARD_DECKS.filter((d) => d.subjectCode === subject);
    const matched = allForSub.filter((d) => {
      if (subject === '9709' && d.strand === 'Mechanics' && !includeMathMechanics) {
        return false;
      }
      if (!d.level || d.level === 'BOTH' || studyLevel === 'ALL') return true;
      return d.level === studyLevel;
    });
    return matched.length > 0 ? matched : allForSub;
  }, [includeMathMechanics, studyLevel, subject]);

  const [selectedDeckId, setSelectedDeckId] = useState(
    () => OPEN_FLASHCARD_DECKS.find((d) => d.subjectCode === initialSub)?.id || ''
  );

  const activeDeck = useMemo(
    () => subjectDecks.find((d) => d.id === selectedDeckId) || subjectDecks[0],
    [selectedDeckId, subjectDecks]
  );

  const [cardsByDeck, setCardsByDeck] = useState<Record<string, OpenFlashcard[]>>({});
  const [customCards, setCustomCards] = useState<OpenFlashcard[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [currentIdx, setCurrentIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [practiceOnly, setPracticeOnly] = useState(false);
  const [shuffledOrder, setShuffledOrder] = useState<string[] | null>(null);
  const [viewMode, setViewMode] = useState<'study' | 'list'>('study');

  // Search open-source Wikipedia concept to add to deck
  const [conceptQuery, setConceptQuery] = useState('');
  const [searchingConcept, setSearchingConcept] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const first = subjectDecks[0]?.id || '';
    if (!subjectDecks.some((d) => d.id === selectedDeckId)) {
      setSelectedDeckId(first);
    }
  }, [selectedDeckId, subjectDecks]);

  useEffect(() => {
    if (!activeDeck || cardsByDeck[activeDeck.id]) return;
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    (async () => {
      try {
        const titlesParam = activeDeck.articleTitles.join('|');
        const res = await apiFetch(
          `/api/open-study?action=flashcards&titles=${encodeURIComponent(titlesParam)}`
        );
        if (!res.ok) {
          if (!cancelled) setLoadError('Could not fetch Wikipedia flashcards right now.');
          return;
        }
        const data = (await res.json()) as { cards?: OpenFlashcard[] };
        if (!cancelled) {
          setCardsByDeck((prev) => ({
            ...prev,
            [activeDeck.id]: data.cards || [],
          }));
        }
      } catch {
        if (!cancelled) setLoadError('Network error reaching open-source flashcard service.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeDeck, cardsByDeck]);

  const deckCards = useMemo(() => {
    const base = activeDeck ? cardsByDeck[activeDeck.id] || [] : [];
    const seen = new Set(base.map((c) => c.id));
    const merged = [...customCards.filter((c) => !seen.has(c.id)), ...base];
    const filtered = practiceOnly
      ? merged.filter((c) => progressMap[c.id]?.status !== 'mastered')
      : merged;
    if (!shuffledOrder) return filtered;
    const orderIdx = new Map(shuffledOrder.map((id, i) => [id, i]));
    return [...filtered].sort(
      (a, b) => (orderIdx.get(a.id) ?? 999) - (orderIdx.get(b.id) ?? 999)
    );
  }, [activeDeck, cardsByDeck, customCards, practiceOnly, progressMap, shuffledOrder]);

  const safeIdx = deckCards.length > 0 ? Math.min(currentIdx, deckCards.length - 1) : 0;
  const activeCard = deckCards[safeIdx] || null;

  const deckMasteredCount = useMemo(() => {
    const base = activeDeck ? cardsByDeck[activeDeck.id] || [] : [];
    return base.filter((c) => progressMap[c.id]?.status === 'mastered').length;
  }, [activeDeck, cardsByDeck, progressMap]);

  const goNext = useCallback(() => {
    if (deckCards.length === 0) return;
    setFlipped(false);
    setCurrentIdx((i) => (i + 1) % deckCards.length);
  }, [deckCards.length]);

  const goPrev = useCallback(() => {
    if (deckCards.length === 0) return;
    setFlipped(false);
    setCurrentIdx((i) => (i - 1 + deckCards.length) % deckCards.length);
  }, [deckCards.length]);

  useEffect(() => {
    if (viewMode !== 'study' || !activeCard) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeCard, goNext, goPrev, viewMode]);

  const handleShuffle = () => {
    const ids = deckCards.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledOrder(ids);
    setCurrentIdx(0);
    setFlipped(false);
    onNotify('Shuffled active flashcard deck.');
  };

  const handleSearchConcept = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = conceptQuery.trim();
    if (q.length < 2 || searchingConcept) return;
    setSearchingConcept(true);
    try {
      const res = await apiFetch(
        `/api/open-study?action=search_flashcard&q=${encodeURIComponent(q)}`
      );
      if (!res.ok) {
        onNotify('Could not search Wikipedia for that concept.');
        return;
      }
      const data = (await res.json()) as { cards?: OpenFlashcard[] };
      const found = data.cards || [];
      if (found.length === 0) {
        onNotify(`No Wikipedia concept article found for "${q}".`);
        return;
      }
      const top = found[0];
      setCustomCards((prev) => [top, ...prev.filter((c) => c.id !== top.id)]);
      setConceptQuery('');
      setCurrentIdx(0);
      setFlipped(false);
      setViewMode('study');
      onNotify(`Added "${top.term}" from Wikipedia.`, 'success');
    } finally {
      setSearchingConcept(false);
    }
  };

  const totalBaseInDeck = activeDeck ? (cardsByDeck[activeDeck.id] || []).length : 0;

  return (
    <section className="space-y-6">
      <div className="border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-[#5A5F58] dark:text-[#9C9F97]">
            Open-Source Concept Decks · Wikipedia CC BY-SA 4.0
          </p>
          <h2 className="font-display text-2xl font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] mt-0.5">
            Active Recall Flashcards
          </h2>
          <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] mt-1">
            Every definition &amp; illustration is fetched live from open-source Wikipedia articles — flip to recall, mark mastered or practice again.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'study' ? 'list' : 'study'))}
            className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {viewMode === 'study' ? (
              <>
                <List className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                <span>Browse All Cards</span>
              </>
            ) : (
              <>
                <Layers className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                <span>Flip Study Mode</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleShuffle}
            disabled={deckCards.length < 2}
            className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Shuffle className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
            <span>Shuffle</span>
          </button>
        </div>
      </div>

      {/* Subject & Deck Bar */}
      <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-4 space-y-4 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <label
              htmlFor="flashcards-subject-select"
              className="text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97] whitespace-nowrap"
            >
              Subject:
            </label>
            <select
              id="flashcards-subject-select"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setCurrentIdx(0);
                setFlipped(false);
                setShuffledOrder(null);
              }}
              className="bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs font-semibold rounded-lg px-3 py-1.5 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
            >
              {SUBJECT_CATALOG.filter((s) =>
                OPEN_FLASHCARD_DECKS.some((d) => d.subjectCode === s.code)
              ).map((s) => (
                <option key={s.code} value={s.code}>
                  {s.label}
                </option>
              ))}
            </select>

            {onChangeStudyLevel && (
              <div
                role="group"
                aria-label="Curriculum track filter"
                className="inline-flex bg-[#EDEBE4] dark:bg-[#141615] p-0.5 rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] gap-0.5"
              >
                {(
                  [
                    { id: 'AS', label: 'AS' },
                    { id: 'A2', label: 'A2' },
                    { id: 'ALL', label: 'AS + A2' },
                  ] as Array<{ id: StudyLevel; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeStudyLevel(opt.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      studyLevel === opt.id
                        ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                        : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {subject === '9709' && studyLevel !== 'A2' && (
              <label className="inline-flex items-center gap-1.5 text-xs text-[#1E211E] dark:text-[#ECEBE6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeMathMechanics}
                  onChange={(e) => setIncludeMathMechanics(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[var(--accent-solid)]"
                />
                <span>Include Paper 4 (Mechanics)</span>
              </label>
            )}

            <label className="inline-flex items-center gap-2 text-xs text-[#1E211E] dark:text-[#ECEBE6] cursor-pointer">
              <input
                type="checkbox"
                checked={practiceOnly}
                onChange={(e) => {
                  setPracticeOnly(e.target.checked);
                  setCurrentIdx(0);
                  setFlipped(false);
                }}
                className="w-3.5 h-3.5 accent-[var(--accent-solid)]"
              />
              <span>Need practice only</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {subjectDecks.map((deck) => {
            const active = deck.id === activeDeck?.id;
            return (
              <button
                key={deck.id}
                type="button"
                onClick={() => {
                  setSelectedDeckId(deck.id);
                  setCurrentIdx(0);
                  setFlipped(false);
                  setShuffledOrder(null);
                }}
                className={`p-3.5 rounded-[10px] border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-wash)] border-[var(--accent-solid)]'
                    : 'bg-[#FAF9F5] dark:bg-[#141615] border-[#E4E2DA] dark:border-[#2B2F2C] hover:border-[#D8D5CB] dark:hover:border-[#3D423E]'
                }`}
              >
                <p className="text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                  {deck.title}
                </p>
                <p className="text-[11px] text-[#5A5F58] dark:text-[#9C9F97] mt-0.5 line-clamp-1">
                  {deck.subtitle}
                </p>
              </button>
            );
          })}
        </div>

        {/* Add Any Open-Source Wikipedia Concept */}
        <form
          onSubmit={handleSearchConcept}
          className="pt-3 border-t border-[#E4E2DA] dark:border-[#2B2F2C] flex flex-wrap items-center gap-2"
        >
          <Search className="w-3.5 h-3.5 text-[#7A7E75] dark:text-[#7E8279] shrink-0" />
          <input
            type="text"
            value={conceptQuery}
            onChange={(e) => setConceptQuery(e.target.value)}
            placeholder="Pull any extra Wikipedia concept card into this session (e.g. Le Chatelier, Kirchhoff)..."
            className="flex-1 min-w-[200px] bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] rounded-lg px-3 py-1.5 text-xs text-[#1E211E] dark:text-[#ECEBE6] placeholder-[#7A7E75] dark:placeholder-[#7E8279] focus:outline-none focus:border-[var(--accent-solid)]"
          />
          <button
            type="submit"
            disabled={searchingConcept}
            className="px-3.5 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{searchingConcept ? 'Fetching...' : 'Add Wikipedia Card'}</span>
          </button>
        </form>
      </div>

      {/* Main Flashcard Stage */}
      {loading && deckCards.length === 0 ? (
        <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-12 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97] inline-flex items-center justify-center gap-2 w-full">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-ink)]" />
          <span>Fetching open-source cards from Wikipedia...</span>
        </div>
      ) : loadError && deckCards.length === 0 ? (
        <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-10 text-center text-xs text-[#B83232] dark:text-[#F28B82]">
          {loadError}
        </div>
      ) : deckCards.length === 0 ? (
        <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
            All cards in this deck are mastered!
          </p>
          <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">
            Uncheck &ldquo;Need practice only&rdquo; to review mastered cards again.
          </p>
        </div>
      ) : viewMode === 'list' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {deckCards.map((card) => {
            const st = progressMap[card.id]?.status;
            return (
              <div
                key={card.id}
                className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-5 flex flex-col justify-between gap-4 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-base font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6]">
                      {card.term}
                    </h3>
                    <span
                      className={`text-[11px] font-mono shrink-0 ${
                        st === 'mastered'
                          ? 'text-[#157A4B] dark:text-[#57C49B]'
                          : 'text-[#B4690E] dark:text-[#E3A04F]'
                      }`}
                    >
                      {st === 'mastered' ? 'Mastered' : 'Learning'}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[#5A5F58] dark:text-[#9C9F97]">
                    {card.description}
                  </p>
                  <p className="text-xs text-[#1E211E] dark:text-[#ECEBE6] leading-relaxed">
                    {card.summary}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
                  <a
                    href={card.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-mono text-[var(--accent-ink)] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Wikipedia</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      onSetProgress(card.id, st === 'mastered' ? 'learning' : 'mastered')
                    }
                    className="px-2.5 py-1 bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] rounded-md text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6] cursor-pointer hover:border-[var(--accent-solid)]"
                  >
                    {st === 'mastered' ? 'Mark Learning' : 'Mark Got It'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        activeCard && (
          <div className="max-w-3xl mx-auto space-y-4">
            <div className="flex items-center justify-between text-xs font-mono text-[#5A5F58] dark:text-[#9C9F97] tabular-nums">
              <span>
                Card {safeIdx + 1} / {deckCards.length} · {activeDeck?.title}
              </span>
              <span>
                Mastered in deck: <strong className="text-[var(--accent-ink)]">{deckMasteredCount}</strong>/{totalBaseInDeck}
              </span>
            </div>

            {/* 3D Flip Container */}
            <div className="flashcard-perspective">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setFlipped((f) => !f)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    setFlipped((f) => !f);
                  }
                }}
                aria-label={flipped ? 'Show card term' : 'Flip card to reveal Wikipedia summary'}
                className={`flashcard-inner cursor-pointer ${flipped ? 'is-flipped' : ''}`}
              >
                {/* Front Face */}
                <div className="flashcard-face bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-8 min-h-[300px] flex flex-col items-center justify-center text-center gap-4 shadow-[0_2px_8px_rgba(24,24,21,0.04)] dark:shadow-none">
                  <p className="text-[11px] font-mono uppercase tracking-widest text-[var(--accent-ink)]">
                    {activeCard.source}
                  </p>
                  <h3 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6]">
                    {activeCard.term}
                  </h3>
                  <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] max-w-md">
                    {activeCard.description}
                  </p>
                  <span className="mt-4 text-[11px] font-mono text-[#7A7E75] dark:text-[#7E8279]">
                    Click card or press Space to reveal explanation
                  </span>
                </div>

                {/* Back Face */}
                <div className="flashcard-face flashcard-back bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[var(--accent-solid)] rounded-[12px] p-7 min-h-[300px] flex flex-col justify-between gap-4 shadow-[0_2px_8px_rgba(24,24,21,0.04)] dark:shadow-none">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent-ink)]">
                        {activeCard.term}
                      </p>
                      <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] mt-0.5">
                        {activeCard.description}
                      </p>
                    </div>
                    {activeCard.thumbnailUrl && !brokenImages[activeCard.id] && (
                      <img
                        src={activeCard.thumbnailUrl}
                        alt={activeCard.term}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [activeCard.id]: true }))
                        }
                        className="w-20 h-20 object-cover rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C] shrink-0"
                      />
                    )}
                  </div>

                  <p className="text-sm text-[#1E211E] dark:text-[#ECEBE6] leading-relaxed">
                    {activeCard.summary}
                  </p>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#E4E2DA] dark:border-[#2B2F2C] text-xs">
                    <a
                      href={activeCard.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="font-mono text-[var(--accent-ink)] hover:underline inline-flex items-center gap-1"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Read full Wikipedia article</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <span className="text-[11px] font-mono text-[#7A7E75] dark:text-[#7E8279]">
                      Click to flip back
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Action & Navigation Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goPrev}
                  className="px-3.5 py-2 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="px-3.5 py-2 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Next</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSetProgress(activeCard.id, 'learning');
                    goNext();
                  }}
                  className={`px-4 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    progressMap[activeCard.id]?.status === 'learning'
                      ? 'bg-[#B4690E] border-[#B4690E] text-white'
                      : 'bg-[#FDF8EE] dark:bg-[#281F12] border-[#E5CFA8] dark:border-[#533D1B] text-[#B4690E] dark:text-[#E3A04F]'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Practice Again</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSetProgress(activeCard.id, 'mastered');
                    goNext();
                  }}
                  className="px-4 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Got It</span>
                </button>
              </div>
            </div>
          </div>
        )
      )}
    </section>
  );
};
