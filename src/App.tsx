import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { QUESTIONS, Question, QuestionType } from './data/questions';

const RESULT_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbw00EtPyhylfx8ZUg3o7CFvc5g44RK17byvTJqy8kMY6grcfIVpTAT7Enu9NenGnBFR/exec';

const COUNT_OPTIONS = [20, 40, 60, 80, 100] as const;
type QuestionCount = (typeof COUNT_OPTIONS)[number];
type ScreenMode = 'start' | 'quiz' | 'result';

interface QuizItem {
  question: Question;
  shuffledOptions: string[];
}

function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildStratifiedQuiz(count: QuestionCount): QuizItem[] {
  if (count === 100) {
    return shuffleArray(QUESTIONS).map((question) => ({
      question,
      shuffledOptions: shuffleArray(question.dapAn),
    }));
  }

  const topics = Array.from(new Set(QUESTIONS.map((q) => q.chuDe)));
  const shuffledTopics = shuffleArray(topics);
  const perTopic = count / topics.length; // 2, 4, 6, or 8

  // Bank distribution per topic: 5 Anh-Viet, and 5 split as (3 Viet-Anh + 2 Dien-tu) or (2 Viet-Anh + 3 Dien-tu).
  // Target exact type ratios across the whole set: 50% Anh-Viet, 25% Viet-Anh, 25% Dien-tu.
  const avPerTopic = perTopic / 2; // 1, 2, 3, or 4
  const remainingPerTopic = perTopic - avPerTopic; // 1, 2, 3, or 4
  const totalVaNeeded = count / 4; // 5, 10, 15, or 20
  const totalDtNeeded = count / 4; // 5, 10, 15, or 20

  let vaLeft = totalVaNeeded;
  let dtLeft = totalDtNeeded;
  const selected: Question[] = [];

  shuffledTopics.forEach((topic, idx) => {
    const topicQuestions = QUESTIONS.filter((q) => q.chuDe === topic);
    const avPool = shuffleArray(topicQuestions.filter((q) => q.kieu === 'Anh-Viet'));
    const vaPool = shuffleArray(topicQuestions.filter((q) => q.kieu === 'Viet-Anh'));
    const dtPool = shuffleArray(topicQuestions.filter((q) => q.kieu === 'Dien-tu'));

    selected.push(...avPool.slice(0, avPerTopic));

    const topicsRemainingAfterThis = shuffledTopics.length - 1 - idx;
    const baseEach = Math.floor(remainingPerTopic / 2);
    let takeVa = baseEach;
    let takeDt = baseEach;

    if (remainingPerTopic % 2 === 1) {
      // Odd remainder (for 20 or 60 questions): alternate/balance VA vs DT while respecting pool availability
      const maxExtraVa = vaPool.length - baseEach;
      const maxExtraDt = dtPool.length - baseEach;

      if (vaLeft - baseEach > topicsRemainingAfterThis * baseEach && maxExtraVa > 0 && vaLeft >= dtLeft) {
        takeVa += 1;
      } else if (dtLeft - baseEach > topicsRemainingAfterThis * baseEach && maxExtraDt > 0) {
        takeDt += 1;
      } else if (vaLeft > dtLeft && maxExtraVa > 0) {
        takeVa += 1;
      } else if (maxExtraDt > 0) {
        takeDt += 1;
      } else {
        takeVa += 1;
      }
    }

    selected.push(...vaPool.slice(0, takeVa), ...dtPool.slice(0, takeDt));
    vaLeft -= takeVa;
    dtLeft -= takeDt;
  });

  // Safety fallback if any edge-case rounding ever leaves fewer items
  if (selected.length < count) {
    const pickedIds = new Set(selected.map((q) => q.cau));
    const extras = shuffleArray(QUESTIONS.filter((q) => !pickedIds.has(q.cau)));
    selected.push(...extras.slice(0, count - selected.length));
  }

  return shuffleArray(selected).map((question) => ({
    question,
    shuffledOptions: shuffleArray(question.dapAn),
  }));
}

function getEncouragingMessage(correct: number, total: number): string {
  if (total === 0) return 'Em đã hoàn thành bài luyện tập rồi!';
  const ratio = correct / total;
  if (correct === total) {
    return 'Tuyệt vời! Em đã trả lời đúng toàn bộ số câu hỏi.';
  }
  if (ratio >= 0.8) {
    return 'Rất tốt! Em ghi nhớ từ vựng rất chắc chắn.';
  }
  if (ratio >= 0.5) {
    return 'Làm tốt lắm! Xem lại vài từ bên dưới để nhớ lâu hơn nhé.';
  }
  return 'Em đã hoàn thành bài luyện tập rồi! Hãy xem lại các từ bên dưới để ghi nhớ thêm nhé.';
}

function getTypeLabel(kieu: QuestionType): string {
  if (kieu === 'Anh-Viet') return 'Anh → Việt';
  if (kieu === 'Viet-Anh') return 'Việt → Anh';
  return 'Điền từ';
}

export default function App() {
  const [screen, setScreen] = useState<ScreenMode>('start');
  const [selectedCount, setSelectedCount] = useState<QuestionCount>(20);
  const [quizItems, setQuizItems] = useState<QuizItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [isPracticeWrongMode, setIsPracticeWrongMode] = useState(false);

  const hasSubmittedRef = useRef(false);

  const startMainQuiz = () => {
    const items = buildStratifiedQuiz(selectedCount);
    hasSubmittedRef.current = false;
    setIsPracticeWrongMode(false);
    setQuizItems(items);
    setCurrentIndex(0);
    setAnswers({});
    setScreen('quiz');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startPracticeWrongQuiz = (wrongQuestions: Question[]) => {
    const items: QuizItem[] = shuffleArray(wrongQuestions).map((question) => ({
      question,
      shuffledOptions: shuffleArray(question.dapAn),
    }));
    setIsPracticeWrongMode(true);
    setQuizItems(items);
    setCurrentIndex(0);
    setAnswers({});
    setScreen('quiz');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectOption = (optionValue: string) => {
    const currentItem = quizItems[currentIndex];
    if (!currentItem) return;
    setAnswers((prev) => ({
      ...prev,
      [currentItem.question.cau]: optionValue,
    }));
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const submitQuiz = () => {
    if (!isPracticeWrongMode && !hasSubmittedRef.current) {
      hasSubmittedRef.current = true;
      const correctCount = quizItems.reduce((sum, item) => {
        const chosen = answers[item.question.cau];
        return chosen === item.question.dapAn[0] ? sum + 1 : sum;
      }, 0);

      const payload = {
        ten: 'Trịnh Đông',
        lop: '',
        diem: correctCount,
        tongCau: selectedCount,
        url: window.location.href,
      };

      try {
        fetch(RESULT_ENDPOINT, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
          keepalive: true,
        }).catch((error) => {
          console.error('Lỗi khi gửi kết quả:', error);
        });
      } catch (error) {
        console.error('Lỗi khi gửi kết quả:', error);
      }
    }

    setScreen('result');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNextOrSubmit = () => {
    if (currentIndex < quizItems.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      submitQuiz();
    }
  };

  const handleResetToStart = () => {
    hasSubmittedRef.current = false;
    setIsPracticeWrongMode(false);
    setQuizItems([]);
    setCurrentIndex(0);
    setAnswers({});
    setScreen('start');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Screen 1: Start
  if (screen === 'start') {
    return (
      <div className="min-h-dvh bg-[#F8FAFC] text-slate-900 flex flex-col">
        <header className="w-full border-b border-slate-200 bg-white">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <BookOpen className="w-5 h-5 text-sky-600 shrink-0" aria-hidden="true" />
              <span className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
                Từ vựng 100 câu
              </span>
            </div>
            <span className="text-sm font-medium text-slate-500 whitespace-nowrap">
              10 chủ đề thông dụng
            </span>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-3xl p-6 sm:p-10 shadow-sm">
            <div className="mb-8">
              <p className="text-sm font-semibold text-sky-700 mb-2">
                Luyện từ vựng tiếng Anh
              </p>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight text-balance">
                Chọn số câu em muốn làm hôm nay
              </h1>
              <p className="mt-3 text-base sm:text-lg text-slate-600 leading-relaxed">
                Hệ thống sẽ bốc ngẫu nhiên câu hỏi chia đều theo 10 chủ đề và xáo trộn vị trí đáp án ở mỗi lượt làm.
              </p>
            </div>

            <div
              role="radiogroup"
              aria-label="Số câu muốn làm"
              className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mb-8"
            >
              {COUNT_OPTIONS.map((count) => {
                const isSelected = selectedCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelectedCount(count)}
                    className={`min-h-[68px] sm:min-h-[76px] px-4 py-3 rounded-2xl border-2 text-left transition-all duration-150 flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 ${
                      isSelected
                        ? 'border-sky-600 bg-sky-50 text-sky-950 shadow-sm'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-sky-300 hover:bg-slate-50'
                    }`}
                  >
                    <span className="text-xl sm:text-2xl font-extrabold tabular-nums whitespace-nowrap">
                      {count} câu
                    </span>
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-sky-600 text-white'
                          : 'border-2 border-slate-300 bg-white'
                      }`}
                      aria-hidden="true"
                    >
                      {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={startMainQuiz}
              className="w-full min-h-[56px] px-6 py-4 rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.99] text-white text-lg sm:text-xl font-bold transition-all duration-150 flex items-center justify-center gap-2.5 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2"
            >
              <span>Bắt đầu</span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </main>
      </div>
    );
  }

  // Screen 2: Quiz
  if (screen === 'quiz') {
    const currentItem = quizItems[currentIndex];
    const total = quizItems.length;
    const selectedOption = currentItem ? answers[currentItem.question.cau] : undefined;
    const isLast = currentIndex === total - 1;
    const progressPercent = total > 0 ? Math.round(((currentIndex + 1) / total) * 100) : 0;

    if (!currentItem) {
      return null;
    }

    return (
      <div className="min-h-dvh bg-[#F8FAFC] text-slate-900 flex flex-col">
        {/* Compact sticky top header — stays well under 15% viewport height on mobile */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-2.5">
            <div className="flex items-center justify-between gap-4 mb-2">
              <span className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
                Từ vựng 100 câu
              </span>
              <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-700 tabular-nums whitespace-nowrap">
                {isPracticeWrongMode && (
                  <>
                    <span className="text-amber-700 font-semibold">Luyện lại</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                  </>
                )}
                <span>
                  Câu {currentIndex + 1} / {total}
                </span>
              </div>
            </div>
            <div
              className="w-full h-2 bg-slate-100 rounded-full overflow-hidden"
              role="progressbar"
              aria-valuenow={currentIndex + 1}
              aria-valuemin={1}
              aria-valuemax={total}
            >
              <div
                className="h-full bg-sky-600 rounded-full transition-all duration-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </header>

        {/* Main Question Area */}
        <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 pt-5 pb-28 sm:pt-8 sm:pb-12">
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-8 shadow-sm">
            {/* Clean unboxed topic metadata */}
            <div className="flex flex-wrap items-center gap-2 text-sm sm:text-base font-semibold text-sky-700 mb-3">
              <span>{currentItem.question.chuDe}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-500 font-medium">
                {getTypeLabel(currentItem.question.kieu)}
              </span>
            </div>

            {/* Question text rendered with dangerouslySetInnerHTML */}
            <h2
              className="text-xl sm:text-3xl font-bold text-slate-900 leading-snug mb-6 sm:mb-8 [&_b]:text-sky-700 [&_b]:font-extrabold [&_u]:underline [&_u]:decoration-sky-500 [&_u]:decoration-2 [&_u]:underline-offset-4"
              dangerouslySetInnerHTML={{ __html: currentItem.question.hoi }}
            />

            {/* 4 Options without A/B/C/D */}
            <div
              role="radiogroup"
              aria-label="Các phương án trả lời"
              className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4"
            >
              {currentItem.shuffledOptions.map((optionText, idx) => {
                const isChosen = selectedOption === optionText;
                return (
                  <button
                    key={`${currentItem.question.cau}-${idx}`}
                    type="button"
                    role="radio"
                    aria-checked={isChosen}
                    onClick={() => handleSelectOption(optionText)}
                    className={`min-h-[60px] sm:min-h-[68px] w-full px-5 py-3.5 rounded-2xl border-2 text-left transition-all duration-150 flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 ${
                      isChosen
                        ? 'border-sky-600 bg-sky-50 text-sky-950 shadow-sm'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-sky-300 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="text-lg sm:text-xl font-semibold leading-snug [&_b]:font-extrabold [&_u]:underline"
                      dangerouslySetInnerHTML={{ __html: optionText }}
                    />
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isChosen
                          ? 'bg-sky-600 text-white'
                          : 'border-2 border-slate-300 bg-white'
                      }`}
                      aria-hidden="true"
                    >
                      {isChosen && <Check className="w-4 h-4 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop inline navigation controls */}
          <div className="hidden sm:flex items-center justify-between gap-4 mt-6">
            <button
              type="button"
              onClick={handlePrevious}
              disabled={currentIndex === 0}
              className="min-h-[52px] px-6 py-3 rounded-2xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed text-base font-bold transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              <span>Câu trước</span>
            </button>

            <button
              type="button"
              onClick={handleNextOrSubmit}
              disabled={!selectedOption}
              className={`min-h-[52px] px-8 py-3 rounded-2xl text-white text-base font-bold transition-all duration-150 flex items-center gap-2 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed shadow-sm ${
                isLast
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-sky-600 hover:bg-sky-700'
              }`}
            >
              <span>{isLast ? 'Nộp bài' : 'Câu tiếp theo'}</span>
              {isLast ? (
                <Check className="w-5 h-5" aria-hidden="true" />
              ) : (
                <ArrowRight className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </main>

        {/* Mobile sticky thumb-zone bottom bar */}
        <div className="sm:hidden fixed bottom-0 left-0 right-0 z-20 bg-white/95 backdrop-blur-sm border-t border-slate-200 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handlePrevious}
              disabled={currentIndex === 0}
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-base font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Câu trước</span>
            </button>

            <button
              type="button"
              onClick={handleNextOrSubmit}
              disabled={!selectedOption}
              className={`flex-1 min-h-[48px] px-4 py-2.5 rounded-xl text-white text-base font-bold flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed transition-colors ${
                isLast
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-sky-600 hover:bg-sky-700'
              }`}
            >
              <span>{isLast ? 'Nộp bài' : 'Câu tiếp theo'}</span>
              {isLast ? (
                <Check className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Screen 3: Result
  const total = quizItems.length;
  const evaluatedItems = quizItems.map((item) => {
    const chosen = answers[item.question.cau] ?? '';
    const correctAnswer = item.question.dapAn[0];
    const isCorrect = chosen === correctAnswer;
    return {
      question: item.question,
      chosen,
      correctAnswer,
      isCorrect,
    };
  });

  const correctItems = evaluatedItems.filter((item) => item.isCorrect);
  const wrongItems = evaluatedItems.filter((item) => !item.isCorrect);
  const score = correctItems.length;
  const encouragingMessage = getEncouragingMessage(score, total);

  // Topic stats preserving bank order
  const topicStatsMap = new Map<string, { correct: number; total: number }>();
  for (const item of evaluatedItems) {
    const current = topicStatsMap.get(item.question.chuDe) ?? { correct: 0, total: 0 };
    topicStatsMap.set(item.question.chuDe, {
      correct: current.correct + (item.isCorrect ? 1 : 0),
      total: current.total + 1,
    });
  }
  const topicStats = Array.from(topicStatsMap.entries());

  return (
    <div className="min-h-dvh bg-[#F8FAFC] text-slate-900 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-sky-600 shrink-0" aria-hidden="true" />
            <span className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
              Từ vựng 100 câu
            </span>
          </div>
          {isPracticeWrongMode && (
            <span className="text-sm font-semibold text-amber-700 whitespace-nowrap">
              Chế độ luyện câu sai
            </span>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
        {/* Score Summary Card */}
        <section className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
            <div>
              <p className="text-sm font-semibold text-sky-700 mb-1 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{isPracticeWrongMode ? 'Kết quả luyện lại' : 'Kết quả bài làm'}</span>
              </p>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tabular-nums tracking-tight">
                Em đúng {score} / {total} câu
              </h1>
              <p className="mt-2.5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                {encouragingMessage}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              {wrongItems.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    startPracticeWrongQuiz(wrongItems.map((item) => item.question))
                  }
                  className="min-h-[52px] px-5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-base font-bold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shadow-sm"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Làm lại các câu vừa sai ({wrongItems.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleResetToStart}
                className="min-h-[52px] px-6 py-3 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-base font-bold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shadow-sm"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Làm lại</span>
              </button>
            </div>
          </div>
        </section>

        {/* Topic Breakdown */}
        <section className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm">
          <h2 className="text-xl font-extrabold text-slate-900 mb-4">
            Thống kê theo chủ đề
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
            {topicStats.map(([topic, stat]) => {
              const pct = Math.round((stat.correct / stat.total) * 100);
              return (
                <div key={topic} className="py-2 border-b border-slate-100 last:border-b-0">
                  <div className="flex items-center justify-between gap-3 mb-1.5">
                    <span className="text-base font-semibold text-slate-800">
                      {topic}
                    </span>
                    <span className="text-base font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {stat.correct} / {stat.total}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        stat.correct === stat.total ? 'bg-emerald-500' : 'bg-sky-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Wrong Answers Detail */}
        {wrongItems.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-extrabold text-slate-900">
              Các câu làm sai ({wrongItems.length})
            </h2>
            <div className="space-y-4">
              {wrongItems.map((item) => (
                <article
                  key={item.question.cau}
                  className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm"
                >
                  <p className="text-sm font-semibold text-sky-700 mb-1.5">
                    {item.question.chuDe}
                  </p>
                  <h3
                    className="text-lg sm:text-xl font-bold text-slate-900 mb-4 [&_b]:text-sky-700 [&_u]:underline [&_u]:decoration-sky-500"
                    dangerouslySetInnerHTML={{ __html: item.question.hoi }}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 flex items-start gap-2.5">
                      <XCircle
                        className="w-5 h-5 text-rose-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div>
                        <span className="block text-xs font-semibold text-rose-700">
                          Em chọn
                        </span>
                        <span
                          className="text-base sm:text-lg font-bold text-rose-950"
                          dangerouslySetInnerHTML={{ __html: item.chosen }}
                        />
                      </div>
                    </div>

                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-start gap-2.5">
                      <CheckCircle2
                        className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div>
                        <span className="block text-xs font-semibold text-emerald-700">
                          Đáp án đúng
                        </span>
                        <span
                          className="text-base sm:text-lg font-bold text-emerald-950"
                          dangerouslySetInnerHTML={{ __html: item.correctAnswer }}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="text-base text-slate-700 leading-relaxed">
                    {item.question.giaiThich}
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Correct Answers Compact List (only green checkmarks) */}
        {correctItems.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm">
            <h2 className="text-xl font-extrabold text-slate-900 mb-4">
              Các câu làm đúng ({correctItems.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {correctItems.map((item) => (
                <div
                  key={item.question.cau}
                  className="flex items-center gap-2.5 py-2 px-3 rounded-xl bg-emerald-50/60 border border-emerald-100"
                >
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 shrink-0"
                    aria-hidden="true"
                  />
                  <span
                    className="text-base font-medium text-slate-800 truncate [&_b]:font-bold"
                    dangerouslySetInnerHTML={{ __html: item.question.hoi }}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Bottom action buttons for easy thumb reach after reviewing */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pb-6">
          {wrongItems.length > 0 && (
            <button
              type="button"
              onClick={() =>
                startPracticeWrongQuiz(wrongItems.map((item) => item.question))
              }
              className="min-h-[52px] px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-base font-bold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shadow-sm"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Làm lại các câu vừa sai ({wrongItems.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleResetToStart}
            className="min-h-[52px] px-8 py-3 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-base font-bold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shadow-sm"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Làm lại</span>
          </button>
        </div>
      </main>
    </div>
  );
}
