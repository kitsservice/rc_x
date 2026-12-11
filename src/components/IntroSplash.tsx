import React, { useCallback, useEffect, useRef, useState } from 'react';

interface IntroSplashProps {
  logoUrl?: string;
  businessName?: string;
  onComplete: () => void;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  hue: string;
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseRadius: number;
  alpha: number;
  tint: 'crimson' | 'blood' | 'ember';
  phase: number;
}

interface Streak {
  x: number;
  y: number;
  speed: number;
  len: number;
  color: string;
}

interface LetterSprite {
  src: string;
  zIndex?: number;
}

const LETTER_SPRITES: readonly LetterSprite[] = [
  { src: './assets/intro/r1.png' },
  { src: './assets/intro/c1.png' },
  { src: './assets/intro/x.png', zIndex: 10 },
  { src: './assets/intro/f.png' },
  { src: './assets/intro/a.png' },
  { src: './assets/intro/c2.png' },
  { src: './assets/intro/t.png' },
  { src: './assets/intro/o.png' },
  { src: './assets/intro/r2.png' }
];

// Synchronized to intro-car.mp4 (13s clip, cutting at 10.15s right as the car blasts past the lens)
const VIDEO_PLAYBACK_RATE = 1.25;
const VIDEO_LETTERS_START_S = 5.4;
const VIDEO_LAUNCH_BOOST_S = 9.15;
const VIDEO_CUTOFF_TIME_S = 10.15;
const POST_VIDEO_HOLD_MS = 2600;
const FADE_OUT_MS = 520;
const LETTER_STAGGER_MS = 105;

export const IntroSplash: React.FC<IntroSplashProps> = ({
  logoUrl,
  businessName,
  onComplete
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const completedRef = useRef(false);
  const postVideoStartRef = useRef<number | null>(null);
  const videoFailedRef = useRef(false);

  const [exiting, setExiting] = useState(false);
  const [lettersStarted, setLettersStarted] = useState(false);
  const [launchBoost, setLaunchBoost] = useState(false);
  const [videoEndedPhase, setVideoEndedPhase] = useState(false);
  const [taglineVisible, setTaglineVisible] = useState(false);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    setExiting(true);
    window.setTimeout(onComplete, FADE_OUT_MS);
  }, [onComplete]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finish();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [finish]);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setVideoEndedPhase(true);
      setLettersStarted(true);
      setTaglineVisible(true);
      const quickTimer = window.setTimeout(finish, 450);
      return () => window.clearTimeout(quickTimer);
    }

    const videoEl = videoRef.current;
    if (videoEl) {
      videoEl.defaultMuted = true;
      videoEl.muted = true;
      videoEl.playsInline = true;
      videoEl.playbackRate = VIDEO_PLAYBACK_RATE;
      void videoEl.play().catch(() => {
        if (postVideoStartRef.current === null) {
          videoFailedRef.current = true;
          postVideoStartRef.current = performance.now();
          setLettersStarted(true);
          setVideoEndedPhase(true);
        }
      });
    }

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      if (!canvas || !ctx) return;
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const sparks: Spark[] = Array.from({ length: 75 }, () => ({
      x: Math.random() * width * 0.9,
      y: height * (0.2 + Math.random() * 0.65),
      vx: (Math.random() - 0.25) * 0.9,
      vy: -0.35 - Math.random() * 0.95,
      r: 0.9 + Math.random() * 2.2,
      alpha: 0.35 + Math.random() * 0.65,
      hue: Math.random() > 0.3 ? '#ef4444' : '#fb923c'
    }));

    const smokePuffs: SmokePuff[] = Array.from({ length: 34 }, (_, i) => ({
      x: (width / 26) * i + (Math.random() - 0.5) * 110,
      y: height * (0.22 + Math.random() * 0.64),
      vx: (i % 2 === 0 ? 1 : -1) * (0.35 + Math.random() * 0.55),
      vy: -0.18 - Math.random() * 0.26,
      baseRadius: Math.max(135, Math.min(320, width * (0.16 + Math.random() * 0.14))),
      alpha: 0.2 + Math.random() * 0.18,
      tint: i % 3 === 0 ? 'crimson' : i % 3 === 1 ? 'blood' : 'ember',
      phase: Math.random() * Math.PI * 2
    }));

    const streaks: Streak[] = [
      { x: -160, y: height * 0.64, speed: 22, len: 240, color: '#ef4444' },
      { x: width + 160, y: height * 0.7, speed: -24, len: 260, color: '#ff6b00' },
      { x: -320, y: height * 0.78, speed: 26, len: 270, color: '#dc2626' }
    ];

    let rafId = 0;
    let shownLetters = false;
    let shownBoost = false;
    let shownTagline = false;
    const mountTime = performance.now();

    const drawFrame = (elapsed: number, videoTime: number, inPostVideo: boolean, boosting: boolean) => {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      const smokePower = inPostVideo
        ? 1.05
        : boosting
          ? 0.45 +
            ((videoTime - VIDEO_LAUNCH_BOOST_S) /
              Math.max(0.1, VIDEO_CUTOFF_TIME_S - VIDEO_LAUNCH_BOOST_S)) *
              0.75
          : videoTime >= 2.0
            ? 0.44
            : 0.28;

      if (inPostVideo) {
        const bgGrad = ctx.createRadialGradient(
          width * 0.5,
          height * 0.63,
          14,
          width * 0.5,
          height * 0.63,
          width * 0.65
        );
        bgGrad.addColorStop(0, 'rgba(220, 38, 38, 0.32)');
        bgGrad.addColorStop(0.5, 'rgba(153, 27, 27, 0.16)');
        bgGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);
      }

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const puff of smokePuffs) {
        puff.x += puff.vx + Math.cos(elapsed * 0.0012 + puff.phase) * 0.34;
        puff.y += puff.vy + Math.sin(elapsed * 0.0017 + puff.phase) * 0.2;
        const r = puff.baseRadius * (1 + Math.sin(elapsed * 0.0019 + puff.phase) * 0.12);

        if (puff.x < -r) puff.x = width + r;
        if (puff.x > width + r) puff.x = -r;
        if (puff.y < height * 0.12) puff.y = height * 0.84;

        const a = Math.min(0.46, puff.alpha * smokePower);
        const smokeGrad = ctx.createRadialGradient(puff.x, puff.y, r * 0.08, puff.x, puff.y, r);

        if (puff.tint === 'crimson') {
          smokeGrad.addColorStop(0, `rgba(239, 68, 68, ${a})`);
          smokeGrad.addColorStop(0.5, `rgba(185, 28, 28, ${a * 0.54})`);
        } else if (puff.tint === 'blood') {
          smokeGrad.addColorStop(0, `rgba(220, 38, 38, ${a * 0.96})`);
          smokeGrad.addColorStop(0.55, `rgba(127, 29, 29, ${a * 0.52})`);
        } else {
          smokeGrad.addColorStop(0, `rgba(249, 115, 22, ${a * 0.88})`);
          smokeGrad.addColorStop(0.5, `rgba(185, 28, 28, ${a * 0.48})`);
        }
        smokeGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = smokeGrad;
        ctx.beginPath();
        ctx.arc(puff.x, puff.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (inPostVideo) {
        ctx.save();
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.16)';
        ctx.lineWidth = 1;
        const horizonY = height * 0.62;
        for (let i = -7; i <= 7; i++) {
          ctx.beginPath();
          ctx.moveTo(width * 0.5 + i * 26, horizonY);
          ctx.lineTo(width * 0.5 + i * 175, height);
          ctx.stroke();
        }
        const trackDepth = height - horizonY;
        for (let j = 0; j < 5; j++) {
          const phase = (elapsed * 0.0016 + j / 5) % 1;
          const y = horizonY + Math.pow(phase, 2.2) * trackDepth;
          ctx.globalAlpha = phase * 0.25;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
        ctx.restore();
        ctx.globalAlpha = 1;
      }

      if (inPostVideo || boosting) {
        for (const st of streaks) {
          st.x += st.speed;
          if (st.speed > 0 && st.x > width + 240) st.x = -st.len - 60;
          if (st.speed < 0 && st.x < -st.len - 240) st.x = width + 140;

          const grad = ctx.createLinearGradient(st.x, st.y, st.x + st.len, st.y);
          grad.addColorStop(0, 'transparent');
          grad.addColorStop(0.5, st.color);
          grad.addColorStop(1, 'transparent');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(st.x, st.y);
          ctx.lineTo(st.x + st.len, st.y);
          ctx.stroke();
        }
      }

      for (const s of sparks) {
        s.x += s.vx;
        s.y += s.vy;
        if (s.y < 10) {
          s.y = height * 0.78;
          s.x = Math.random() * width * 0.9;
        }
        ctx.globalAlpha = s.alpha * (inPostVideo ? 1 : 0.65);
        ctx.fillStyle = s.hue;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      if (completedRef.current) return;
      const elapsed = now - mountTime;
      const currentVideo = videoRef.current;
      const videoTime = currentVideo ? currentVideo.currentTime : 0;

      if (videoTime >= VIDEO_LETTERS_START_S && !shownLetters) {
        shownLetters = true;
        setLettersStarted(true);
      }
      if (videoTime >= VIDEO_LAUNCH_BOOST_S && !shownBoost) {
        shownBoost = true;
        setLaunchBoost(true);
      }

      if (
        postVideoStartRef.current === null &&
        ((currentVideo && (videoTime >= VIDEO_CUTOFF_TIME_S || currentVideo.ended)) ||
          videoFailedRef.current ||
          (elapsed > 2800 && videoTime < 0.15))
      ) {
        postVideoStartRef.current = now;
        if (!shownLetters) {
          shownLetters = true;
          setLettersStarted(true);
        }
        setVideoEndedPhase(true);
      }

      const inPostVideo = postVideoStartRef.current !== null;
      const postElapsed = inPostVideo ? now - postVideoStartRef.current! : 0;

      if (inPostVideo && postElapsed >= 150 && !shownTagline) {
        shownTagline = true;
        setTaglineVisible(true);
      }

      drawFrame(elapsed, videoTime, inPostVideo, shownBoost);

      if (inPostVideo && postElapsed >= POST_VIDEO_HOLD_MS) {
        finish();
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [finish]);

  const customBusinessTitle =
    businessName &&
    businessName !== 'RC RACING HUB' &&
    businessName !== 'RC X FACTOR'
      ? businessName
      : null;

  return (
    <div
      role="dialog"
      aria-label="RC X Factor Game Intro"
      className={`fixed inset-0 z-[10001] h-dvh w-full overflow-hidden bg-[#040509] select-none transition-opacity duration-500 ${
        exiting ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Garage & Supercar Entrance Video with Responsive Mobile Framing & Launch Boost Shake */}
      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-center ${
          launchBoost && !videoEndedPhase ? 'intro-launch-shake' : ''
        }`}
      >
        <video
          ref={videoRef}
          src="./assets/intro-car.mp4"
          muted
          playsInline
          autoPlay
          preload="auto"
          onLoadedMetadata={(e) => {
            e.currentTarget.muted = true;
            e.currentTarget.playbackRate = VIDEO_PLAYBACK_RATE;
          }}
          onError={() => {
            videoFailedRef.current = true;
          }}
          className={`intro-speed-zoom h-full w-full portrait:h-auto portrait:max-h-full portrait:object-contain portrait:[mask-image:linear-gradient(to_bottom,transparent_0%,black_7%,black_93%,transparent_100%)] landscape:object-cover transition-opacity duration-500 ${
            videoEndedPhase ? 'opacity-0' : 'opacity-100'
          }`}
        />
      </div>

      {/* Crimson Color-Grade & Vignette Over Video */}
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
          videoEndedPhase
            ? 'bg-[#040509]/88'
            : 'bg-[radial-gradient(circle_at_center,transparent_32%,rgba(4,5,9,0.86)_100%)]'
        }`}
      />
      {launchBoost && !videoEndedPhase && (
        <div className="pointer-events-none absolute inset-0 bg-radial from-red-500/20 via-transparent to-transparent transition-opacity duration-300" />
      )}

      {/* Red Smoke, Speed Streaks, Track Grid & Sparks Overlay */}
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />

      {/* Extra Animated Red Smoke Vignettes */}
      <div
        className={`intro-red-smoke-pulse pointer-events-none absolute -left-24 bottom-4 h-96 w-[440px] rounded-full bg-radial from-red-600/42 via-red-800/20 to-transparent blur-3xl transition-opacity duration-500 sm:h-[460px] sm:w-[600px] ${
          videoEndedPhase ? 'opacity-100' : 'opacity-45'
        }`}
      />
      <div
        className={`intro-red-smoke-pulse pointer-events-none absolute -right-24 top-1/5 h-80 w-96 rounded-full bg-radial from-red-500/32 via-orange-700/14 to-transparent blur-3xl transition-opacity duration-500 sm:h-[420px] sm:w-[520px] ${
          videoEndedPhase ? 'opacity-100' : 'opacity-45'
        }`}
      />

      {/* Post-Launch Arena Checkered Corner & Horizon Laser */}
      <div
        className={`transition-opacity duration-500 ${
          videoEndedPhase ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="intro-checkered-corner pointer-events-none absolute top-0 right-0 h-60 w-80 opacity-85 sm:h-72 sm:w-96" />
        <div className="intro-horizon-flare pointer-events-none absolute top-[63%] left-1/2 flex w-[88%] max-w-4xl -translate-x-1/2 -translate-y-1/2 items-center justify-center">
          <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-red-500 to-transparent shadow-[0_0_28px_6px_rgba(239,68,68,0.9)]" />
          <div className="absolute h-10 w-64 rounded-full bg-red-600/45 blur-xl" />
          <div className="absolute h-2 w-24 rounded-full bg-white blur-[2px]" />
        </div>
      </div>

      {/* Game Feature Callout + Logo Lockup:
          Starts in upper garage bay above the car roof while the car revs,
          then glides smoothly to center stage as the car blasts past! */}
      <div className="pointer-events-none relative z-10 flex h-full flex-col items-center justify-center px-3 text-center sm:px-6">
        <div
          className={`flex flex-col items-center transition-all duration-700 ease-out ${
            videoEndedPhase
              ? 'translate-y-0 scale-105'
              : 'portrait:-translate-y-[24vh] landscape:-translate-y-[22vh] scale-95'
          }`}
        >
          {logoUrl ? (
            <div
              className={`relative px-3 py-1 ${
                lettersStarted ? 'intro-logo-slam opacity-100' : 'opacity-0'
              }`}
            >
              <img
                src={logoUrl}
                alt={customBusinessTitle || 'RC X Factor'}
                className="h-auto w-[240px] max-w-[82vw] object-contain sm:w-[340px]"
              />
            </div>
          ) : (
            <div
              aria-label="RC X FACTOR — THE ULTIMATE RC RACING CLUB"
              className="relative aspect-[1013/335] w-[280px] max-w-[88vw] sm:w-[440px] md:w-[540px]"
            >
              <img
                src="./assets/intro/upper.png"
                alt="RC X Factor"
                loading="eager"
                decoding="sync"
                className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${
                  taglineVisible ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {!taglineVisible &&
                LETTER_SPRITES.map((sprite, idx) => (
                  <div
                    key={sprite.src}
                    style={{
                      animationDelay: `${idx * LETTER_STAGGER_MS}ms`,
                      zIndex: sprite.zIndex ?? 1
                    }}
                    className={`pointer-events-none absolute inset-0 ${
                      lettersStarted ? 'intro-letter-drop' : 'opacity-0'
                    }`}
                  >
                    <img
                      src={sprite.src}
                      alt=""
                      aria-hidden="true"
                      loading="eager"
                      decoding="sync"
                      className="h-full w-full object-contain"
                    />
                  </div>
                ))}

              <div
                className={`pointer-events-none absolute inset-0 z-20 ${
                  taglineVisible ? 'intro-sub-fade opacity-100' : 'opacity-0'
                }`}
              >
                <img
                  src="./assets/intro/tagline.png"
                  alt="The Ultimate RC Racing Club — Race Build Explore"
                  loading="eager"
                  decoding="sync"
                  className="h-full w-full object-contain"
                />
              </div>
            </div>
          )}

          {customBusinessTitle && (
            <div
              className={`mt-2 text-xs font-black tracking-[0.24em] text-red-400 uppercase sm:text-sm ${
                taglineVisible ? 'intro-sub-fade opacity-100' : 'opacity-0'
              }`}
            >
              {customBusinessTitle}
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={finish}
        className="absolute right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 cursor-pointer rounded-xl border border-zinc-700/80 bg-black/80 px-3 py-1.5 text-xs font-semibold text-zinc-200 backdrop-blur-sm transition hover:border-orange-400 hover:text-white sm:right-6 sm:bottom-4"
      >
        Skip Intro &rarr;
      </button>
    </div>
  );
};
