import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useIsMobile } from '../hooks/useIsMobile';
import type { JournalSettings, MemoryPin, ScrapbookSpread } from '../types/scrapbook';
import { formatNiceDate, MONTH_NAMES, parseStrictIsoDate } from '../utils/imageUtils';
import { playPageFlipSound } from '../utils/soundUtils';
import { ScrapbookPageCanvas } from './ScrapbookPageCanvas';

interface YearRecapModalProps {
  pins: MemoryPin[];
  settings: JournalSettings;
  onClose: () => void;
  onOpenPinInEditor: (pin: MemoryPin) => void;
  forceMobile?: boolean;
  soundEnabled?: boolean;
}

type BookChapterSlide =
  | {
      kind: 'year-cover';
      id: string;
      year: string;
      totalTrips: number;
      totalPhotos: number;
      monthsCount: number;
    }
  | {
      kind: 'month-intro';
      id: string;
      monthIndex: number;
      monthName: string;
      year: string;
      trips: MemoryPin[];
    }
  | {
      kind: 'spread';
      id: string;
      monthName: string;
      pin: MemoryPin;
      spread: ScrapbookSpread;
      spreadNumber: number;
    };

const FALLBACK_YEAR = String(new Date().getFullYear());

export const YearRecapModal: React.FC<YearRecapModalProps> = ({
  pins,
  settings,
  onClose,
  onOpenPinInEditor,
  forceMobile = false,
  soundEnabled = true,
}) => {
  const years = useMemo(() => {
    const found = Array.from(
      new Set(
        pins
          .filter((p) => p.status !== 'wishlist')
          .map((p) => {
            const parsed = parseStrictIsoDate(p.dateVisited);
            return parsed ? String(parsed.y) : '';
          })
          .filter(Boolean),
      ),
    );
    if (found.length === 0) return [FALLBACK_YEAR];
    return found.sort().reverse();
  }, [pins]);

  const [requestedYear, setSelectedYear] = useState(years[0]);
  const selectedYear = years.includes(requestedYear) ? requestedYear : years[0];
  const [slideIdx, setSlideIdx] = useState(0);
  const [mobileSide, setMobileSide] = useState<'left' | 'right'>('left');
  const [flipDir, setFlipDir] = useState<'next' | 'prev' | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const rafIdRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const isMobile = useIsMobile(forceMobile);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);


  const triggerFlip = (dir: 'next' | 'prev') => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
    }
    setFlipDir(null);
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      if (mountedRef.current) {
        setFlipDir(dir);
      }
    });
  };

  const slides = useMemo<BookChapterSlide[]>(() => {
    const yearPins = pins
      .filter((p) => {
        if (p.status === 'wishlist') return false;
        const parsed = parseStrictIsoDate(p.dateVisited);
        return parsed ? String(parsed.y) === selectedYear : false;
      })
      .sort((a, b) => a.dateVisited.localeCompare(b.dateVisited));

    const byMonth = new Map<number, MemoryPin[]>();
    yearPins.forEach((pin) => {
      const parsed = parseStrictIsoDate(pin.dateVisited);
      if (!parsed) return;
      const m = parsed.m - 1;
      const arr = byMonth.get(m) ?? [];
      arr.push(pin);
      byMonth.set(m, arr);
    });

    const totalPhotos = yearPins.reduce(
      (sum, p) =>
        sum +
        p.spreads.reduce(
          (s2, sp) =>
            s2 +
            sp.leftPage.items.filter((i) => i.type === 'photo').length +
            sp.rightPage.items.filter((i) => i.type === 'photo').length,
          0,
        ),
      0,
    );

    const out: BookChapterSlide[] = [
      {
        kind: 'year-cover',
        id: `cover-${selectedYear}`,
        year: selectedYear,
        totalTrips: yearPins.length,
        totalPhotos,
        monthsCount: byMonth.size,
      },
    ];

    const sortedMonths = Array.from(byMonth.keys()).sort((a, b) => a - b);
    for (const mIdx of sortedMonths) {
      const monthName = MONTH_NAMES[mIdx] ?? 'Month';
      const trips = byMonth.get(mIdx) ?? [];
      out.push({
        kind: 'month-intro',
        id: `month-${selectedYear}-${mIdx}`,
        monthIndex: mIdx,
        monthName,
        year: selectedYear,
        trips,
      });

      for (const pin of trips) {
        pin.spreads.forEach((spread, idx) => {
          out.push({
            kind: 'spread',
            id: `recap-${pin.id}-${spread.id}`,
            monthName,
            pin,
            spread,
            spreadNumber: idx + 1,
          });
        });
      }
    }

    return out;
  }, [pins, selectedYear]);

  const safeSlideIdx = slides.length > 0 ? Math.min(slideIdx, slides.length - 1) : 0;


  // Auto-play animation loop
  useEffect(() => {
    if (!isPlaying) return;
    const current = slides[safeSlideIdx];
    const delayMs = current?.kind === 'spread' ? (isMobile ? 2800 : 3800) : 2600;
    const timer = window.setTimeout(() => {
      if (isMobile && current?.kind === 'spread' && mobileSide === 'left') {
        triggerFlip('next');
        setMobileSide('right');
        return;
      }
      if (safeSlideIdx >= slides.length - 1) {
        setIsPlaying(false);
        return;
      }
      const next = safeSlideIdx + 1;
      triggerFlip('next');
      setSlideIdx(next);
      setMobileSide('left');
      if (next >= slides.length - 1 && (!isMobile || slides[next]?.kind !== 'spread')) {
        setIsPlaying(false);
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [isPlaying, safeSlideIdx, slides, isMobile, mobileSide]);

  const currentSlide = slides[safeSlideIdx] ?? slides[0];

  const goToSlide = (targetIdx: number, side: 'left' | 'right' = 'left') => {
    if (targetIdx < 0 || targetIdx >= slides.length) return;
    playPageFlipSound(soundEnabled);
    const dir =
      targetIdx > safeSlideIdx || (targetIdx === safeSlideIdx && side === 'right') ? 'next' : 'prev';
    triggerFlip(dir);
    setSlideIdx(targetIdx);
    setMobileSide(side);
  };

  const handlePrev = () => {
    setIsPlaying(false);
    if (isMobile && currentSlide.kind === 'spread' && mobileSide === 'right') {
      goToSlide(safeSlideIdx, 'left');
      return;
    }
    const prevIdx = safeSlideIdx - 1;
    if (prevIdx < 0) return;
    const prevSlide = slides[prevIdx];
    goToSlide(prevIdx, isMobile && prevSlide?.kind === 'spread' ? 'right' : 'left');
  };

  const handleNext = () => {
    setIsPlaying(false);
    if (isMobile && currentSlide.kind === 'spread' && mobileSide === 'left') {
      goToSlide(safeSlideIdx, 'right');
      return;
    }
    if (safeSlideIdx >= slides.length - 1) return;
    goToSlide(safeSlideIdx + 1, 'left');
  };

  const monthAnchors = useMemo(() => {
    return slides
      .map((sl, index) => ({ sl, index }))
      .filter(({ sl }) => sl.kind === 'month-intro');
  }, [slides]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="year-recap-title"
      className="absolute inset-0 z-[1100] flex flex-col desk-surface overflow-hidden"
    >
      {/* Header */}
      <header
        className={`shrink-0 bg-[#FFFDF8]/95 backdrop-blur border-b border-[#D4BC96] flex items-center justify-between gap-2 ${
          isMobile ? 'px-2.5 py-2' : 'px-6 py-2.5'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to Map"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#EFE3CF] hover:bg-[#E5D3B5] text-[#382B22] text-xs font-semibold cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {!isMobile && <span>Back to Map</span>}
          </button>

          <div className="min-w-0">
            <h2
              id="year-recap-title"
              className={`font-display font-bold text-[#382B22] truncate flex items-center gap-1.5 ${
                isMobile ? 'text-sm' : 'text-lg'
              }`}
            >
              <CalendarHeart className="w-4 h-4 text-[#9B4228] shrink-0" aria-hidden="true" />
              <span className="truncate">{isMobile ? 'Year Recap' : 'Combined Year-End Scrapbook'}</span>
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <select
            aria-label="Select recap year"
            value={selectedYear}
            onChange={(e) => {
              setSelectedYear(e.target.value);
              setSlideIdx(0);
              setMobileSide('left');
              setIsPlaying(false);
            }}
            className="rounded-xl border border-[#D4BC96] bg-[#F6EFE2] px-2 py-1.5 text-xs font-bold text-[#382B22] cursor-pointer"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {isMobile ? y : `${y} Chronicle`}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-pressed={isPlaying}
            onClick={() => {
              if (safeSlideIdx >= slides.length - 1 && (!isMobile || mobileSide === 'right')) {
                setSlideIdx(0);
                setMobileSide('left');
              }
              setIsPlaying((p) => !p);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl text-xs font-bold shadow cursor-pointer transition ${
              isMobile ? 'px-3 py-1.5' : 'px-4 py-1.5 text-sm'
            } ${
              isPlaying
                ? 'bg-[#382B22] text-white'
                : 'bg-[#A84D33] text-white hover:brightness-105'
            }`}
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>{isMobile ? 'Play' : 'Play Year Recap'}</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Progress Strip */}
      <div className="shrink-0 h-1.5 bg-[#E5D5BC]">
        <div
          className="h-full bg-[#A84D33] transition-all duration-500"
          style={{ width: `${((safeSlideIdx + 1) / Math.max(1, slides.length)) * 100}%` }}
        />
      </div>

      {/* Main Flipbook Stage */}
      <main
        className={`flex-1 overflow-y-auto flex flex-col items-center book-perspective ${
          isMobile ? 'p-3' : 'p-6'
        }`}
      >
        <div
          className={`my-auto w-full max-w-5xl flex ${
            isMobile ? 'flex-col items-center gap-3' : 'items-center justify-center gap-4'
          }`}
        >
          {!isMobile && (
            <button
              type="button"
              aria-label="Previous slide"
              onClick={handlePrev}
              disabled={safeSlideIdx === 0}
              className="p-3 rounded-full bg-[#FFFDF8] border border-[#D4BC96] shadow hover:bg-[#EFE3CF] disabled:opacity-30 cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-5 h-5 text-[#382B22]" />
            </button>
          )}

          {/* Animated Book Frame */}
          <div
            key={`${currentSlide.id}-${isMobile ? mobileSide : 'both'}`}
            className={`w-full ${isMobile ? 'max-w-[360px]' : 'flex-1 max-w-4xl'} ${
              flipDir === 'next'
                ? 'animate-flip-next'
                : flipDir === 'prev'
                  ? 'animate-flip-prev'
                  : 'animate-pop-in'
            }`}
          >
            {currentSlide.kind === 'year-cover' && (
              <div
                className={`rounded-3xl bg-gradient-to-br from-[#5A3E2B] via-[#4A3222] to-[#362216] border-4 border-[#8D684A] text-[#FDF6EC] shadow-[0_24px_60px_rgba(45,30,15,0.32)] text-center relative overflow-hidden ${
                  isMobile ? 'p-6' : 'p-12'
                }`}
              >
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#F4D38B]/20 border border-[#F4D38B]/40 text-[#F7DFBE] text-xs font-bold mb-3">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  Annual Adventure Chronicle
                </div>

                <h1 className={`font-display font-bold ${isMobile ? 'text-4xl' : 'text-6xl'}`}>
                  Ang Ating {currentSlide.year}
                </h1>
                <p className={`font-hand text-[#F7DFBE] mt-2 break-words ${isMobile ? 'text-2xl' : 'text-3xl'}`}>
                  {settings.bookTitle} • {settings.coupleNames}
                </p>

                <div className={`mt-6 grid grid-cols-3 max-w-md mx-auto ${isMobile ? 'gap-2' : 'gap-3'}`}>
                  <div className="rounded-2xl bg-black/20 border border-white/15 p-3">
                    <div className={`font-display font-bold ${isMobile ? 'text-2xl' : 'text-3xl'}`}>
                      {currentSlide.totalTrips}
                    </div>
                    <div className="text-xs opacity-90">Trips</div>
                  </div>
                  <div className="rounded-2xl bg-black/20 border border-white/15 p-3">
                    <div className={`font-display font-bold ${isMobile ? 'text-2xl' : 'text-3xl'}`}>
                      {currentSlide.totalPhotos}
                    </div>
                    <div className="text-xs opacity-90">Photos</div>
                  </div>
                  <div className="rounded-2xl bg-black/20 border border-white/15 p-3">
                    <div className={`font-display font-bold ${isMobile ? 'text-2xl' : 'text-3xl'}`}>
                      {currentSlide.monthsCount}
                    </div>
                    <div className="text-xs opacity-90">Months</div>
                  </div>
                </div>

                <div className="mt-7 flex justify-center gap-3">
                  {slides.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setIsPlaying(true)}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#F4D38B] text-[#2E2118] font-bold text-sm shadow-lg hover:brightness-105 cursor-pointer"
                    >
                      <Play className="w-4 h-4" aria-hidden="true" />
                      Start Animated Recap
                    </button>
                  ) : (
                    <p className="text-sm opacity-90">
                      Wala pang pinned trips for {currentSlide.year}. Drop a pin sa mapa!
                    </p>
                  )}
                </div>
              </div>
            )}

            {currentSlide.kind === 'month-intro' && (
              <div
                className={`rounded-3xl paper-parchment border-4 border-[#6A4A35] shadow-[0_22px_55px_rgba(45,30,15,0.28)] text-center relative overflow-hidden ${
                  isMobile ? 'p-5' : 'p-10'
                }`}
              >
                <span className="inline-block px-4 py-1 rounded-full bg-[#A84D33] text-white text-xs font-bold tracking-wider uppercase">
                  Chapter • {currentSlide.year}
                </span>
                <h2 className={`font-display font-bold text-[#382B22] mt-3 ${isMobile ? 'text-4xl' : 'text-6xl'}`}>
                  {currentSlide.monthName}
                </h2>
                <p className={`font-hand text-[#5A473A] mt-1 ${isMobile ? 'text-xl' : 'text-2xl'}`}>
                  {currentSlide.trips.length}{' '}
                  {currentSlide.trips.length === 1 ? 'lugar na napuntahan' : 'mga lugar na napuntahan'}
                </p>

                <div
                  className={`mt-5 grid gap-2.5 mx-auto text-left ${
                    isMobile || currentSlide.trips.length === 1
                      ? 'grid-cols-1 max-w-sm'
                      : 'grid-cols-2 gap-3 max-w-xl'
                  }`}
                >
                  {currentSlide.trips.map((trip) => (
                    <div
                      key={trip.id}
                      className="rounded-2xl bg-[#FFFDF8]/90 border border-[#D4BC96] p-3 shadow-sm flex items-start gap-2.5"
                    >
                      <div className="w-8 h-8 rounded-full bg-[#F4D38B] flex items-center justify-center shrink-0 mt-0.5">
                        <MapPin className="w-4 h-4 text-[#9B4228]" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-[#382B22] truncate">
                          {trip.title}
                        </div>
                        <div className="text-xs font-semibold text-[#9B4228] truncate">
                          {trip.locationName}
                        </div>
                        <div className="text-[11px] text-[#5A473A]">
                          {formatNiceDate(trip.dateVisited)} • {trip.mood}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {currentSlide.kind === 'spread' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="text-xs font-bold text-[#382B22] truncate">
                    {currentSlide.monthName} —{' '}
                    <span className="text-[#9B4228]">{currentSlide.pin.title}</span>{' '}
                    {!isMobile && (
                      <span className="font-normal text-[#5A473A]">
                        ({currentSlide.pin.locationName})
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      onOpenPinInEditor(currentSlide.pin);
                    }}
                    className="text-xs font-semibold text-[#2F5233] underline underline-offset-2 cursor-pointer shrink-0"
                  >
                    Edit page
                  </button>
                </div>

                {isMobile && (
                  <div className="flex items-center justify-center gap-1.5">
                    <button
                      type="button"
                      aria-pressed={mobileSide === 'left'}
                      onClick={() => {
                        setIsPlaying(false);
                        goToSlide(safeSlideIdx, 'left');
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                        mobileSide === 'left'
                          ? 'bg-[#382B22] text-white'
                          : 'bg-[#FFFDF8] border border-[#D4BC96] text-[#5A473A]'
                      }`}
                    >
                      Left Page
                    </button>
                    <button
                      type="button"
                      aria-pressed={mobileSide === 'right'}
                      onClick={() => {
                        setIsPlaying(false);
                        goToSlide(safeSlideIdx, 'right');
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                        mobileSide === 'right'
                          ? 'bg-[#382B22] text-white'
                          : 'bg-[#FFFDF8] border border-[#D4BC96] text-[#5A473A]'
                      }`}
                    >
                      Right Page
                    </button>
                  </div>
                )}

                <div className="rounded-2xl bg-[#6A4A35] p-2 shadow-[0_22px_50px_rgba(45,30,15,0.28)] border-2 border-[#4B3424]">
                  {isMobile ? (
                    <ScrapbookPageCanvas
                      page={
                        mobileSide === 'left'
                          ? currentSlide.spread.leftPage
                          : currentSlide.spread.rightPage
                      }
                      readOnly
                      compact
                    />
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5 relative">
                      <ScrapbookPageCanvas page={currentSlide.spread.leftPage} readOnly />
                      <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-5 z-30 bg-gradient-to-r from-black/15 via-black/30 to-black/15 opacity-55" />
                      <ScrapbookPageCanvas page={currentSlide.spread.rightPage} readOnly />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {isMobile ? (
            <div className="flex items-center justify-between w-full max-w-[360px] px-0.5">
              <button
                type="button"
                aria-label="Previous slide"
                onClick={handlePrev}
                disabled={safeSlideIdx === 0 && (currentSlide.kind !== 'spread' || mobileSide === 'left')}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-[#FFFDF8] border border-[#D4BC96] text-xs font-bold text-[#382B22] shadow-xs disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                Prev
              </button>
              <span className="text-xs font-bold text-[#5A473A] bg-[#FFFDF8]/85 px-3 py-1 rounded-full border border-[#D4BC96]/60">
                Slide {safeSlideIdx + 1} / {slides.length}
              </span>
              <button
                type="button"
                aria-label="Next slide"
                onClick={handleNext}
                disabled={
                  safeSlideIdx >= slides.length - 1 &&
                  (currentSlide.kind !== 'spread' || mobileSide === 'right')
                }
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-[#FFFDF8] border border-[#D4BC96] text-xs font-bold text-[#382B22] shadow-xs disabled:opacity-35 cursor-pointer"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              aria-label="Next slide"
              onClick={handleNext}
              disabled={safeSlideIdx >= slides.length - 1}
              className="p-3 rounded-full bg-[#FFFDF8] border border-[#D4BC96] shadow hover:bg-[#EFE3CF] disabled:opacity-30 cursor-pointer shrink-0"
            >
              <ChevronRight className="w-5 h-5 text-[#382B22]" />
            </button>
          )}
        </div>
      </main>

      {/* Month Jump Timeline Bar */}
      <footer className="shrink-0 bg-[#FFFDF8] border-t border-[#D4BC96] px-2.5 sm:px-3 py-2">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 flex-1 py-0.5">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                goToSlide(0);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold cursor-pointer shrink-0 ${
                safeSlideIdx === 0
                  ? 'bg-[#5A3E2B] text-[#F7DFBE]'
                  : 'bg-[#F6EFE2] text-[#382B22] hover:bg-[#EFE3CF]'
              }`}
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Cover
            </button>

            {monthAnchors.map(({ sl, index }) => {
              if (sl.kind !== 'month-intro') return null;
              const isActive =
                currentSlide.kind === 'month-intro'
                  ? currentSlide.monthIndex === sl.monthIndex
                  : currentSlide.kind === 'spread' && currentSlide.monthName === sl.monthName;

              return (
                <button
                  key={sl.id}
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    goToSlide(index);
                  }}
                  className={`px-2.5 py-1 rounded-full text-xs font-bold cursor-pointer shrink-0 transition ${
                    isActive
                      ? 'bg-[#A84D33] text-white shadow-xs'
                      : 'bg-[#F6EFE2] text-[#5A473A] hover:bg-[#EFE3CF]'
                  }`}
                >
                  {sl.monthName.slice(0, 3)}
                </button>
              );
            })}
          </div>

          <span className="text-[11px] sm:text-xs font-bold text-[#5A473A] shrink-0 pl-1.5 border-l border-[#E5D5BC]">
            {safeSlideIdx + 1} / {slides.length}
          </span>
        </div>
      </footer>
    </div>
  );
};
