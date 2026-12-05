import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { imageUrl, getMovieImages, getMovieVideos, getMovieCredits, getTVShowImages, getTVShowVideos, getTVShowCredits } from '../api/tmdb';
import { Play, Info, Volume2, VolumeX, ArrowRight, Calendar, User, X } from 'lucide-react';
import { motion, AnimatePresence, useScroll, useTransform } from 'framer-motion'; // eslint-disable-line no-unused-vars
import useYouTubePlayer from '../hooks/useYouTubePlayer';
import { useMovieModal } from '../context/MovieModalContext';
import { useWatchlist } from '../hooks/useWatchlist';
import { selectBestTrailer } from '../utils/trailerSelector';
import { getReleaseInfo } from '../utils/releaseStatus';
import ShinyPill from './ShinyPill';
import { animate, createScope, createTimeline, stagger } from 'animejs';
import GridPattern from './ui/GridPattern';
import { isMobileDevice } from '../utils/deviceDetector';

// In-memory session audio state: persists across trailer rotations and SPA navigation, resets to muted on page reload
const heroAudioSession = {
    firstClickHandled: false,
    isMuted: true,
};

// In-memory dismissal flag for the Resume notification card (resets on page reload)
let hasDismissedResumeToast = false;

const Hero = ({ movie, onPlay, onInfo, onTrailerStart, isTrailerPlaying, onTrailerEnd }) => {
    const isMobile = isMobileDevice();
    const navigate = useNavigate();
    const { selectedMovieId } = useMovieModal();
    const { entries } = useWatchlist();
    const [logoPath, setLogoPath] = useState(null);
    const [videoKey, setVideoKey] = useState(null);
    const [heroCast, setHeroCast] = useState([]);
    const [showVideo, setShowVideo] = useState(false);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isMuteHovered, setIsMuteHovered] = useState(false);
    const [isMuteFaded, setIsMuteFaded] = useState(false);
    const [ringProgress, setRingProgress] = useState(0); // 0 = start, 1 = end
    const [showResumeToast, setShowResumeToast] = useState(false);
    const [isResumingTransition, setIsResumingTransition] = useState(false);
    const playerContainerRef = useRef(null);
    const muteFadeTimerRef = useRef(null);
    const muteWrapperRef = useRef(null);
    const backgroundRef = useRef(null);
    const contentRef = useRef(null);
    const fallbackTimerRef = useRef(null);
    const trailerEndedRef = useRef(false);
    const pendingFirstUnmuteRef = useRef(false);
    const playerReadyRef = useRef(false);
    const unmuteRef = useRef(null);
    const selectedMovieIdRef = useRef(selectedMovieId);

    const isTV = React.useMemo(() => {
        if (!movie) return false;
        return movie.media_type === 'tv' || !!movie.name || (!movie.title && !!movie.first_air_date);
    }, [movie]);

    // Scope refs for anime.js animations
    const heroScopeRef = useRef(null);
    const scopeRef = useRef(null);

    useEffect(() => {
        if (!movie) return;

        let isScopeCreated = false;
        if (heroScopeRef.current) {
            scopeRef.current = createScope({ root: heroScopeRef }).add(self => {
                self.add('playEntrance', () => {
                    if (movie) {
                        const timeline = createTimeline({
                            defaults: {
                                ease: 'out(3)',
                                duration: 1200
                            }
                        });

                        // 1. Reveal and zoom-in/fade background
                        timeline.add(backgroundRef.current, {
                            opacity: [0, 1],
                            scale: [1.08, 1],
                            duration: 1800,
                            ease: 'out(4)'
                        });

                        // 2. Stagger reveal titles and controls
                        const items = contentRef.current?.querySelectorAll('.hero-anim-item');
                        if (items && items.length > 0) {
                            timeline.add(items, {
                                opacity: [0, 1],
                                translateY: [30, 0],
                                delay: stagger(120),
                                duration: 1000,
                                ease: 'out(4)'
                            }, '-=1400');
                        }

                        timeline.play();
                    }
                });
            });
            isScopeCreated = true;
        }

        if (backgroundRef.current) {
            backgroundRef.current.style.opacity = '1';
            backgroundRef.current.style.transform = 'scale(1)';
        }
        const items = contentRef.current?.querySelectorAll('.hero-anim-item');
        if (items) {
            items.forEach(item => {
                item.style.opacity = '1';
                item.style.transform = 'translateY(0px)';
            });
        }

        return () => {
            if (isScopeCreated && scopeRef.current) {
                scopeRef.current.revert();
            }
        };
    }, [movie?.id]);

    // Handle transition of background when video trailer toggles
    useEffect(() => {
        if (backgroundRef.current && movie) {
            animate(backgroundRef.current, {
                opacity: showVideo ? 0 : 1,
                duration: 800,
                ease: 'inOut(2)'
            });
        }
    }, [showVideo, movie?.id]);

    // Handle mute fade timer
    useEffect(() => {
        if (isMuteHovered) {
            setIsMuteFaded(false);
            if (muteFadeTimerRef.current) clearTimeout(muteFadeTimerRef.current);
        } else {
            muteFadeTimerRef.current = setTimeout(() => {
                setIsMuteFaded(true);
            }, 7000); // 7 seconds before fade
        }
        return () => {
            if (muteFadeTimerRef.current) clearTimeout(muteFadeTimerRef.current);
        };
    }, [isMuteHovered]);

    // Guaranteed to fire at most ONCE per movie — eliminates the double-advance bug
    const triggerTrailerEnd = useCallback(() => {
        if (trailerEndedRef.current) return;
        trailerEndedRef.current = true;
        setShowVideo(false);
        setRingProgress(0);
        if (onTrailerEnd) {
            onTrailerEnd();
        }
    }, [onTrailerEnd]);

    const handlePlayerReady = useCallback(() => {
        // Player is ready
    }, []);

    const handleTrailerEnd = useCallback(() => {
        triggerTrailerEnd();
    }, [triggerTrailerEnd]);

    const handlePlaying = useCallback(() => {
        setIsPlaying(true);
    }, []);

    const isInitialLoad = typeof window !== 'undefined' && !window.XORYA_INITIAL_LOAD_COMPLETE;
    const trailerDelay = isInitialLoad && window.HERO_DELAY ? window.HERO_DELAY : 500;

    const { isMuted, toggleMute, unmute, playerReady, player: ytPlayerRef } = useYouTubePlayer(videoKey, playerContainerRef, {
        active: !isMobile && !!videoKey, // Never mount on mobile — static backdrop only
        onReady: handlePlayerReady,
        onEnd: handleTrailerEnd,
        onError: handleTrailerEnd,
        onPlaying: handlePlaying,
        loop: false, // Disable loop since we're manually controlling rotation
        delayPlay: trailerDelay, // Fast delay on normal rotations, syncs with Intro only on initial load
        preferredMuted: heroAudioSession.isMuted,
    });

    const handleHeroToggleMute = useCallback(() => {
        const nextMuted = !isMuted;
        heroAudioSession.firstClickHandled = true;
        heroAudioSession.isMuted = nextMuted;
        toggleMute();
    }, [isMuted, toggleMute]);

    // Keep latest refs synced for capture-phase first-click auto-unmute
    useEffect(() => {
        playerReadyRef.current = playerReady;
        unmuteRef.current = unmute;
        selectedMovieIdRef.current = selectedMovieId;
    }, [playerReady, unmute, selectedMovieId]);

    // Unmute automatically on user's first click anywhere else on the page (one-time per page load; afterwards only the mute button controls mute state)
    useEffect(() => {
        if (isMobile) return;

        const handleFirstClickAnywhere = (e) => {
            if (heroAudioSession.firstClickHandled) return;

            // Direct click on the mute/unmute button uses its own toggle handler
            if (muteWrapperRef.current && muteWrapperRef.current.contains(e.target)) {
                heroAudioSession.firstClickHandled = true;
                return;
            }

            // Skip modal overlays, Resume notification card, or movie cards that open details modals so hidden Hero audio doesn't play behind them
            if (selectedMovieIdRef.current || e.target?.closest?.('[role="dialog"], .modal-left-anim, .interactive-movie-card, [data-hero-resume-card]')) {
                return;
            }

            heroAudioSession.firstClickHandled = true;
            heroAudioSession.isMuted = false;

            if (playerReadyRef.current && unmuteRef.current) {
                unmuteRef.current();
            } else {
                pendingFirstUnmuteRef.current = true;
            }
        };

        window.addEventListener('click', handleFirstClickAnywhere, { capture: true });
        return () => {
            window.removeEventListener('click', handleFirstClickAnywhere, { capture: true });
        };
    }, [isMobile]);

    // Flush queued first-click unmute once YouTube player finishes initializing
    useEffect(() => {
        if (playerReady && pendingFirstUnmuteRef.current) {
            pendingFirstUnmuteRef.current = false;
            if (!heroAudioSession.isMuted) {
                unmute();
            }
        }
    }, [playerReady, unmute]);

    useEffect(() => {
        if (!movie?.id) {
            setLogoPath(null);
            setVideoKey(null);
            setHeroCast([]);
            setShowVideo(false);
            setIsPlaying(false);
            setRingProgress(0);
            return;
        }

        let isCancelled = false;
        trailerEndedRef.current = false;

        // Reset states on new movie
        setLogoPath(null);
        setVideoKey(null);
        setHeroCast([]);
        setShowVideo(false);
        setIsPlaying(false);
        setRingProgress(0);

        if (fallbackTimerRef.current) {
            clearTimeout(fallbackTimerRef.current);
            fallbackTimerRef.current = null;
        }

        // Fetch Logo
        const fetchImages = isTV ? getTVShowImages(movie.id) : getMovieImages(movie.id);
        fetchImages.then(res => {
            if (isCancelled) return;
            const logos = res?.data?.logos;
            if (logos && logos.length > 0) {
                setLogoPath(logos[0].file_path);
            }
        }).catch(() => { });

        // Fetch Video & Top Cast - Skip on mobile devices
        if (!isMobile) {
            const fetchCredits = isTV ? getTVShowCredits(movie.id) : getMovieCredits(movie.id);
            fetchCredits.then(res => {
                if (isCancelled) return;
                const castList = res?.data?.cast || [];
                const topCast = castList
                    .filter(actor => actor && actor.name)
                    .slice(0, 3);
                setHeroCast(topCast);
            }).catch(() => { });

            const fetchVideos = isTV ? getTVShowVideos(movie.id) : getMovieVideos(movie.id);
            fetchVideos.then(res => {
                if (isCancelled) return;
                const videos = res?.data?.results || [];
                const bestTrailer = selectBestTrailer(videos);
                if (bestTrailer?.key) {
                    setVideoKey(bestTrailer.key);
                } else {
                    // No trailer for this movie — auto-advance after 10s fallback
                    fallbackTimerRef.current = setTimeout(() => {
                        if (!isCancelled) {
                            triggerTrailerEnd();
                        }
                    }, 10000);
                }
            }).catch(err => {
                if (!isCancelled) {
                    console.warn('Error fetching hero trailer:', err);
                    // On error, auto-advance after 10s fallback
                    fallbackTimerRef.current = setTimeout(() => {
                        if (!isCancelled) {
                            triggerTrailerEnd();
                        }
                    }, 10000);
                }
            });
        }

        return () => {
            isCancelled = true;
            if (fallbackTimerRef.current) {
                clearTimeout(fallbackTimerRef.current);
                fallbackTimerRef.current = null;
            }
        };
    }, [movie?.id, isMobile, isTV, triggerTrailerEnd]);

    // Fade-in only after video starts playing + 1.8s delay (allowing 1080p to stabilize)
    useEffect(() => {
        if (isPlaying && !showVideo) {
            const timer = setTimeout(() => {
                setShowVideo(true);
                if (onTrailerStart) {
                    onTrailerStart();
                }
            }, 1800);

            return () => clearTimeout(timer);
        }
    }, [isPlaying, showVideo, onTrailerStart]);

    // Monitor playback to stop 5-6 seconds before end (prevent YouTube suggestion screen)
    // Also drives the countdown ring on the mute button
    useEffect(() => {
        if (!showVideo || !videoKey || !playerReady) {
            setRingProgress(0);
            return;
        }

        const monitorInterval = setInterval(() => {
            try {
                let activePlayer = ytPlayerRef?.current;
                if (!activePlayer && playerContainerRef.current && window.YT?.get) {
                    const players = playerContainerRef.current.querySelectorAll('iframe');
                    const ytPlayers = Array.from(players).map(p => window.YT.get(p.id)).filter(Boolean);
                    activePlayer = ytPlayers[0];
                }

                if (activePlayer && typeof activePlayer.getCurrentTime === 'function' && typeof activePlayer.getDuration === 'function') {
                    const currentTime = activePlayer.getCurrentTime();
                    const duration = activePlayer.getDuration();

                    if (duration > 0) {
                        setRingProgress(Math.min(1, currentTime / duration));

                        const stopTime = Math.max(1, duration - 6); // Stop 5-6 seconds before end

                        if (currentTime >= stopTime) {
                            try {
                                activePlayer.pauseVideo();
                            } catch (e) { }
                            triggerTrailerEnd();
                        }
                    }
                }
            } catch (error) {
                console.warn('Error monitoring playback:', error);
            }
        }, 400);

        return () => clearInterval(monitorInterval);
    }, [showVideo, videoKey, playerReady, triggerTrailerEnd, ytPlayerRef]);

    const isUpcoming = React.useMemo(() => {
        if (!movie) return false;
        const releaseStr = movie.release_date || movie.first_air_date;
        if (!releaseStr) return false;
        return new Date(releaseStr) > new Date();
    }, [movie]);

    const isHeroTrailerActive = !isMobile && (isTrailerPlaying || showVideo);

    const heroEyebrowLabel = React.useMemo(() => {
        if (!movie) return '';
        if (isUpcoming) return '#Most Hyped Upcoming';
        if (movie.vote_average >= 8.0) {
            return isTV ? '#Top Rated Series' : '#1 Top Rated Today';
        }
        if (movie.popularity >= 250) {
            return isTV ? '#1 Trending Series' : '#1 in Trending Today';
        }
        const tags = isTV
            ? ['#1 Trending Series', '#Most Hyped Series', '#Trending Now']
            : ['#1 Trending Today', '#Most Hyped Today', '#1 in Trending'];
        return tags[(movie.id || 0) % tags.length];
    }, [movie, isUpcoming, isTV]);

    const lastWatchedEntry = React.useMemo(() => {
        if (!entries || entries.length === 0) return null;
        const watchingList = entries.filter(e => e && (e.status === 'watching' || e.tierId === 'tier_must'));
        if (watchingList.length === 0) return null;
        return [...watchingList].sort((a, b) => (b.updatedAt || b.addedAt || 0) - (a.updatedAt || a.addedAt || 0))[0];
    }, [entries]);

    const hasLastWatched = Boolean(lastWatchedEntry);

    useEffect(() => {
        if (isMobile || !hasLastWatched || hasDismissedResumeToast) {
            setShowResumeToast(false);
            return;
        }
        const timer = setTimeout(() => {
            if (!hasDismissedResumeToast) {
                setShowResumeToast(true);
            }
        }, 6500);

        return () => clearTimeout(timer);
    }, [isMobile, hasLastWatched]);

    const handleDismissResume = useCallback((e) => {
        e.stopPropagation();
        hasDismissedResumeToast = true;
        setShowResumeToast(false);
    }, []);

    const handleResumeWatch = useCallback(() => {
        if (!lastWatchedEntry || isResumingTransition) return;
        setIsResumingTransition(true);
        const isShow = lastWatchedEntry.type === 'tv';
        const s = lastWatchedEntry.progress?.season || 1;
        const ep = lastWatchedEntry.progress?.episode || 1;
        const targetUrl = isShow
            ? `/watch/tv/${lastWatchedEntry.tmdbId}/season/${s}/episode/${ep}?autofs=true`
            : `/watch/movie/${lastWatchedEntry.tmdbId}?autofs=true`;

        setTimeout(() => {
            navigate(targetUrl);
        }, 220);
    }, [lastWatchedEntry, isResumingTransition, navigate]);

    if (!movie) {
        return (
            <div
                style={{
                    height: isMobile ? '55vh' : '100vh',
                    width: '100%',
                    background: '#050505',
                    position: 'relative'
                }}
            />
        );
    }

    return (
        <div
            ref={heroScopeRef}
            className="hero-section"
            style={{
                height: isMobile ? 'clamp(440px, 120vw, 510px)' : '100vh',
                minHeight: isMobile ? '440px' : undefined,
                maxHeight: isMobile ? '520px' : undefined,
                width: '100%',
                position: 'relative',
                marginBottom: '0',
                overflow: 'visible'
            }}
        >


            {/* Video Background - YouTube IFrame Player API (desktop only) */}
            {/* Using plain div (not motion.div) to prevent Framer Motion re-renders causing jitter */}
            {!isMobile && (
                <div
                    style={{
                        position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
                        zIndex: showVideo ? 2 : -1,
                        opacity: showVideo ? 1 : 0,
                        transition: 'opacity 0.6s ease-in-out',
                        overflow: 'hidden',
                        contain: 'strict',
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                >
                    {/* Responsive iframe container — locked & center-cropped */}
                    <div
                        ref={playerContainerRef}
                        className="yt-player-container"
                        style={{
                            position: 'absolute',
                            top: '50%',
                            left: '50%',
                            transform: 'translate(-50%, -50%) scale(1.15)',
                            width: '100vw',
                            height: '56.25vw',
                            minWidth: '177.78vh',
                            minHeight: '100vh',
                            pointerEvents: 'none',
                            willChange: 'transform',
                            backfaceVisibility: 'hidden',
                        }}
                    />
                </div>
            )}

            {/* Static Background Image - Original TMDB backdrop stretched down behind Trending section */}
            <motion.img
                key={movie.id}
                ref={backgroundRef}
                src={imageUrl(movie.backdrop_path, isMobile ? 'w780' : 'original')}
                alt={movie.title || "Movie backdrop"}
                fetchpriority="high"
                style={{
                    position: 'absolute',
                    top: 0, left: 0, width: '100%',
                    height: isMobile ? '80vh' : '145vh',
                    objectFit: 'cover',
                    objectPosition: isMobile ? 'center top' : 'center 20%',
                    zIndex: 0
                }}
            />

            {/* === OVERLAY SYSTEM (matches 67movies.nl cinematic approach) === */}

            {/* Layer A: Static image overlays — only visible when video is NOT playing */}
            {!showVideo && (
                <>
                    {/* Radial vignette — darkens the edges, keeps center bright */}
                    <div style={{
                        position: 'absolute', top: 0, left: 0, width: '100%',
                        height: isMobile ? '80vh' : '145vh',
                        background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 20%, rgba(0,0,0,0.3) 65%, rgba(0,0,0,0.65) 100%)',
                        zIndex: 1,
                        pointerEvents: 'none'
                    }} />
                    {/* Top-to-bottom gradient — subtle blend so poster shines behind Trending section */}
                    <div style={{
                        position: 'absolute', top: 0, left: 0, width: '100%',
                        height: isMobile ? '80vh' : '145vh',
                        background: 'linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.1) 40%, transparent 60%, rgba(0,0,0,0.2) 80%, rgba(0,0,0,0.85) 100%)',
                        zIndex: 1,
                        pointerEvents: 'none'
                    }} />
                    {/* Left-to-right gradient — keeps left text area readable */}
                    <div style={{
                        position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
                        background: 'linear-gradient(to right, rgba(0,0,0,0.55) 0%, transparent 55%, rgba(0,0,0,0.28) 100%)',
                        zIndex: 1,
                        pointerEvents: 'none'
                    }} />
                </>
            )}

            {/* Layer B: Video overlays — ultra subtle edge vignette to maximize video brightness & color vibrancy */}
            {showVideo && (
                <>
                    {/* Subtle edge vignette — center 60% stays crystal clear and ultra bright */}
                    <div style={{
                        position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
                        background: 'radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,0.12) 80%, rgba(0,0,0,0.35) 100%)',
                        zIndex: 8,
                        pointerEvents: 'none',
                    }} />
                    {/* Bottom fade — smoothly blends into site dark theme at bottom edge only */}
                    <div style={{
                        position: 'absolute',
                        bottom: 0, left: 0,
                        width: '100%',
                        height: '32%',
                        background: 'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.15) 50%, rgba(0,0,0,0.65) 85%, #000 100%)',
                        zIndex: 8,
                        pointerEvents: 'none',
                    }} />
                    {/* Left-side subtle fade — maintains text legibility without dimming central action */}
                    <div style={{
                        position: 'absolute',
                        top: 0, left: 0,
                        width: '38%',
                        height: '100%',
                        background: 'linear-gradient(to right, rgba(0,0,0,0.32) 0%, transparent 100%)',
                        zIndex: 8,
                        pointerEvents: 'none',
                    }} />
                </>
            )}

            {/* Content */}
            <motion.div
                ref={contentRef}
                style={isMobile ? {
                    position: 'absolute',
                    bottom: '1.25rem',
                    left: '1.2rem',
                    right: '1.2rem',
                    maxWidth: '100%',
                    zIndex: 25,
                } : {
                    position: 'absolute',
                    bottom: isTrailerPlaying ? '5vh' : '34vh',
                    left: '4%',
                    maxWidth: '560px',
                    zIndex: 25,
                    transition: 'bottom 1.2s cubic-bezier(0.25, 0.46, 0.45, 0.94), left 1s cubic-bezier(0.25, 0.46, 0.45, 0.94)'
                }}>
                <div
                    className="hero-anim-item"
                    style={{ marginBottom: '0.85rem' }}
                >
                    <div
                        style={isMobile ? undefined : {
                            transform: isHeroTrailerActive ? 'scale(0.82)' : 'scale(1)',
                            transformOrigin: 'left bottom',
                            transition: 'transform 1.2s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
                            willChange: 'transform',
                        }}
                    >
                        {heroEyebrowLabel && (
                            <div
                                style={{
                                    fontFamily: "'Satisfy', 'Playfair Display', cursive",
                                    fontSize: isMobile ? '0.92rem' : '1.08rem',
                                    fontWeight: 400,
                                    letterSpacing: '0.02em',
                                    color: 'rgba(255, 255, 255, 0.92)',
                                    textShadow: '0 2px 12px rgba(0, 0, 0, 0.78)',
                                    marginBottom: '0.24rem',
                                    lineHeight: 1.2,
                                    userSelect: 'none',
                                }}
                            >
                                {heroEyebrowLabel}
                            </div>
                        )}
                        {logoPath ? (
                            <img
                                src={imageUrl(logoPath, 'w500')}
                                alt={movie.title}
                                width="260"
                                height="80"
                                style={{ maxHeight: isMobile ? '72px' : '100px', width: 'auto', display: 'block', objectFit: 'contain' }}
                            />
                        ) : (
                            <h1 className="gradient-text" style={{ fontSize: isMobile ? '1.8rem' : '2.5rem', lineHeight: 1.1 }}>
                                {movie.title}
                            </h1>
                        )}
                    </div>
                </div>


                <div className="hero-anim-item">
                    <div
                        style={{
                            display: 'flex',
                            gap: isMobile ? '0.65rem' : '1rem',
                            alignItems: 'center',
                            ...(isMobile ? {} : {
                                transform: isHeroTrailerActive ? 'scale(0.9)' : 'scale(1)',
                                transformOrigin: 'left bottom',
                                transition: 'transform 1.2s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
                                willChange: 'transform',
                            })
                        }}
                    >
                    {(() => {
                        const releaseInfo = getReleaseInfo(movie);
                        return (
                            <div>
                                <button
                                    onClick={() => {
                                        if (releaseInfo.isUnreleased) {
                                            if (onInfo) onInfo(movie);
                                            if (movie?.id) navigate(`/movie/${movie.id}`);
                                        } else {
                                            if (onPlay) onPlay(movie);
                                            if (movie?.id) {
                                                const mtype = movie.media_type || (movie.name ? 'tv' : 'movie');
                                                navigate(`/watch/${mtype}/${movie.id}?autofs=true`);
                                            }
                                        }
                                    }}
                                    className={releaseInfo.isUnreleased ? 'hero-glass-btn' : 'hero-play-btn'}
                                    style={{
                                        ...(isMobile ? { height: '46px', fontSize: '0.9rem' } : {}),
                                        ...(releaseInfo.isUnreleased ? {
                                            background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.18) 0%, rgba(255, 255, 255, 0.08) 100%)',
                                            border: '1px solid rgba(255, 255, 255, 0.3)',
                                            color: '#ffffff',
                                            backdropFilter: 'blur(16px)',
                                            WebkitBackdropFilter: 'blur(16px)',
                                        } : {})
                                    }}
                                >
                                    {releaseInfo.isUnreleased ? (
                                        <>
                                            <Calendar size={isMobile ? 16 : 18} color="#38bdf8" />
                                            <span>{releaseInfo.label}</span>
                                        </>
                                    ) : (
                                        <>
                                            <Play fill="white" color="white" size={isMobile ? 16 : 18} />
                                            <span>Play Now</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        );
                    })()}

                    <div>
                        <button
                            onClick={() => {
                                if (onInfo) onInfo(movie);
                                if (movie?.id) navigate(`/movie/${movie.id}`);
                            }}
                            className="hero-glass-btn"
                            style={isMobile ? {
                                height: '46px',
                                fontSize: '0.9rem'
                            } : undefined}
                        >
                            <Info size={isMobile ? 18 : 20} />
                            <span>More Info</span>
                        </button>
                    </div>

                    {/* Mute Toggle - Only on desktop (trailer is desktop-only) */}
                    {!isMobile && (() => {
                        // SVG ring geometry
                        const R = 19;           // radius (fits inside 42px wrapper)
                        const CIRC = 2 * Math.PI * R;  // ~119.4
                        const dashOffset = CIRC * (1 - ringProgress);
                        const nearEnd = ringProgress > 0.85;

                        return (
                            <div ref={muteWrapperRef} className="hero-mute-wrapper">
                                {/* Countdown ring — visible only while trailer plays */}
                                <svg
                                    className={`hero-mute-ring${showVideo ? ' visible' : ''}`}
                                    viewBox="0 0 42 42"
                                    aria-hidden="true"
                                >
                                    {/* background track */}
                                    <circle className="hero-mute-ring-track" cx="21" cy="21" r={R} />
                                    {/* animated progress arc */}
                                    <circle
                                        className={`hero-mute-ring-progress${nearEnd ? ' pulsing' : ''}`}
                                        cx="21" cy="21" r={R}
                                        strokeDasharray={CIRC}
                                        strokeDashoffset={dashOffset}
                                    />
                                </svg>

                                <button
                                    onClick={handleHeroToggleMute}
                                    aria-label={isMuted ? "Unmute video" : "Mute video"}
                                    onMouseEnter={() => setIsMuteHovered(true)}
                                    onMouseLeave={() => setIsMuteHovered(false)}
                                    className="hero-mute-btn"
                                    style={{ opacity: isMuteFaded ? 0.3 : 1 }}
                                >
                                    {isMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                                </button>
                            </div>
                        );
                    })()}

                    {/* Soon Releasing Badge */}
                    {isUpcoming && (
                        <div>
                            <div style={{
                                padding: '0.5rem 1rem',
                                borderRadius: '50px',
                                background: 'rgba(239, 68, 68, 0.2)',
                                border: '1px solid rgba(239, 68, 68, 0.4)',
                                color: '#fca5a5',
                                fontSize: '0.75rem',
                                fontWeight: 'bold',
                                textTransform: 'uppercase',
                                letterSpacing: '1px',
                                backdropFilter: 'blur(4px)',
                                whiteSpace: 'nowrap',
                                display: 'flex',
                                alignItems: 'center'
                            }}>
                                Soon Releasing
                            </div>
                        </div>
                    )}
                    </div>
                </div>
            </motion.div>

            {/* Right-side Featured Cast Pills (Desktop, smoothly reveals while trailer plays) */}
            {!isMobile && heroCast.length > 0 && (
                <div
                    aria-hidden={!isHeroTrailerActive}
                    style={{
                        position: 'absolute',
                        right: '4%',
                        bottom: 'calc(5vh + 2px)',
                        zIndex: 25,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                        gap: '0.85rem',
                        flexWrap: 'nowrap',
                        pointerEvents: isHeroTrailerActive ? 'auto' : 'none',
                    }}
                >
                    {heroCast.map((actor, idx) => {
                        const roleText = actor.character
                            ? actor.character.replace(/\s*\(uncredited\)/i, '').trim()
                            : (actor.known_for_department === 'Acting' ? 'Lead Cast' : (actor.known_for_department || 'Cast'));

                        return (
                            <button
                                key={actor.id || `${actor.name}-${idx}`}
                                type="button"
                                onClick={() => actor.id && navigate(`/person/${actor.id}`)}
                                tabIndex={isHeroTrailerActive ? 0 : -1}
                                style={{
                                    position: 'relative',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.8rem',
                                    padding: '0.45rem 1.1rem 0.45rem 0.58rem',
                                    width: 'clamp(185px, 19.5vw, 265px)',
                                    flexShrink: 0,
                                    borderRadius: '12px',
                                    border: '1px solid rgba(255, 255, 255, 0.26)',
                                    background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.06) 55%, rgba(16, 18, 24, 0.24) 100%)',
                                    backdropFilter: 'blur(22px) saturate(180%)',
                                    WebkitBackdropFilter: 'blur(22px) saturate(180%)',
                                    boxShadow: '0 8px 30px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.32)',
                                    color: '#ffffff',
                                    textAlign: 'left',
                                    cursor: actor.id ? 'pointer' : 'default',
                                    outline: 'none',
                                    overflow: 'hidden',
                                    opacity: isHeroTrailerActive ? 1 : 0,
                                    transform: isHeroTrailerActive
                                        ? 'translateY(0px) scale(1)'
                                        : 'translateY(18px) scale(0.95)',
                                    transition: isHeroTrailerActive
                                        ? `opacity 0.85s cubic-bezier(0.22, 1, 0.36, 1) ${2.0 + idx * 0.12}s, transform 0.95s cubic-bezier(0.22, 1, 0.36, 1) ${2.0 + idx * 0.12}s, border-color 0.25s ease, background 0.25s ease`
                                        : 'opacity 0.4s ease, transform 0.4s ease',
                                    willChange: 'transform, opacity',
                                }}
                                onMouseEnter={(e) => {
                                    if (!isHeroTrailerActive) return;
                                    e.currentTarget.style.transform = 'translateY(-3px) scale(1.015)';
                                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.45)';
                                    e.currentTarget.style.background = 'linear-gradient(180deg, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0.11) 55%, rgba(22, 25, 32, 0.34) 100%)';
                                }}
                                onMouseLeave={(e) => {
                                    if (!isHeroTrailerActive) return;
                                    e.currentTarget.style.transform = 'translateY(0px) scale(1)';
                                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.26)';
                                    e.currentTarget.style.background = 'linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.06) 55%, rgba(16, 18, 24, 0.24) 100%)';
                                }}
                            >
                                <div style={{
                                    width: '38px',
                                    height: '42px',
                                    borderRadius: '9px',
                                    padding: '2px',
                                    boxSizing: 'border-box',
                                    overflow: 'hidden',
                                    flexShrink: 0,
                                    background: 'rgba(255, 255, 255, 0.08)',
                                    border: '1px solid rgba(255, 255, 255, 0.24)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}>
                                    {actor.profile_path ? (
                                        <img
                                            src={imageUrl(actor.profile_path, 'w185')}
                                            alt={actor.name}
                                            loading="lazy"
                                            style={{
                                                width: '100%',
                                                height: '100%',
                                                borderRadius: '7px',
                                                objectFit: 'cover',
                                                objectPosition: '50% 10%',
                                                display: 'block'
                                            }}
                                        />
                                    ) : (
                                        <User size={16} color="rgba(255,255,255,0.6)" />
                                    )}
                                </div>

                                <div style={{ position: 'relative', zIndex: 1, minWidth: 0, flex: 1 }}>
                                    <div style={{
                                        fontSize: '0.84rem',
                                        fontWeight: 700,
                                        color: '#ffffff',
                                        lineHeight: 1.25,
                                        whiteSpace: 'nowrap',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        letterSpacing: '-0.01em'
                                    }}>
                                        {actor.name}
                                    </div>
                                    <div style={{
                                        fontSize: '0.7rem',
                                        fontWeight: 400,
                                        color: 'rgba(255, 255, 255, 0.68)',
                                        lineHeight: 1.3,
                                        marginTop: '0.08rem',
                                        whiteSpace: 'nowrap',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                    }}>
                                        {roleText}
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Resume Last Watched Notification Card (Desktop, pops up ~6.5s after load right below the top-right Navbar) */}
            {!isMobile && lastWatchedEntry && (
                <div
                    data-hero-resume-card
                    style={{
                        position: 'absolute',
                        top: '5.35rem',
                        right: '1.45rem',
                        zIndex: 40,
                        pointerEvents: showResumeToast ? 'auto' : 'none',
                    }}
                >
                    <AnimatePresence>
                        {showResumeToast && (() => {
                            const isSeries = lastWatchedEntry.type === 'tv';
                            const seasonNum = lastWatchedEntry.progress?.season || 1;
                            const episodeNum = lastWatchedEntry.progress?.episode || 1;
                            const thumbPath = lastWatchedEntry.poster || lastWatchedEntry.backdrop;

                            return (
                                <motion.div
                                    key={`resume-${lastWatchedEntry.tmdbId}-${seasonNum}-${episodeNum}`}
                                    role="button"
                                    tabIndex={0}
                                    onClick={handleResumeWatch}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            handleResumeWatch();
                                        }
                                    }}
                                    initial={{ opacity: 0, y: -14, scale: 0.94 }}
                                    animate={{
                                        opacity: isResumingTransition ? 0 : 1,
                                        y: isResumingTransition ? -8 : 0,
                                        scale: isResumingTransition ? 0.97 : 1,
                                    }}
                                    exit={{ opacity: 0, y: -10, scale: 0.94 }}
                                    transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                                    whileHover={{ y: 2, scale: 1.015 }}
                                    whileTap={{ scale: 0.985 }}
                                    style={{
                                        position: 'relative',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '0.78rem',
                                        padding: '0.48rem 2rem 0.48rem 0.56rem',
                                        width: 'clamp(245px, 22vw, 300px)',
                                        borderRadius: '18px',
                                        border: '1px solid rgba(255, 255, 255, 0.34)',
                                        background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.03) 48%, rgba(255, 255, 255, 0.08) 100%)',
                                        backdropFilter: 'blur(12px) saturate(210%) brightness(1.08)',
                                        WebkitBackdropFilter: 'blur(12px) saturate(210%) brightness(1.08)',
                                        boxShadow: '0 12px 36px rgba(0, 0, 0, 0.28), inset 0 1px 1.5px rgba(255, 255, 255, 0.52), inset 0 -1px 1px rgba(255, 255, 255, 0.2), inset 1px 0 1px rgba(255, 255, 255, 0.24)',
                                        color: '#ffffff',
                                        textAlign: 'left',
                                        cursor: 'pointer',
                                        outline: 'none',
                                        overflow: 'hidden',
                                        boxSizing: 'border-box',
                                    }}
                                >
                                    {/* Specular Liquid Refraction Sheen */}
                                    <span
                                        aria-hidden="true"
                                        style={{
                                            position: 'absolute',
                                            inset: 0,
                                            borderRadius: 'inherit',
                                            background: 'linear-gradient(125deg, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0.02) 38%, rgba(255, 255, 255, 0) 68%, rgba(255, 255, 255, 0.12) 100%)',
                                            pointerEvents: 'none',
                                        }}
                                    />

                                    {/* Poster Thumbnail */}
                                    <div style={{
                                        position: 'relative',
                                        zIndex: 1,
                                        width: '38px',
                                        height: '44px',
                                        borderRadius: '10px',
                                        padding: '2px',
                                        boxSizing: 'border-box',
                                        overflow: 'hidden',
                                        flexShrink: 0,
                                        background: 'rgba(255, 255, 255, 0.1)',
                                        border: '1px solid rgba(255, 255, 255, 0.34)',
                                        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.4), 0 4px 12px rgba(0, 0, 0, 0.25)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    }}>
                                        {thumbPath ? (
                                            <img
                                                src={imageUrl(thumbPath, 'w185')}
                                                alt={lastWatchedEntry.title}
                                                loading="lazy"
                                                style={{
                                                    width: '100%',
                                                    height: '100%',
                                                    borderRadius: '8px',
                                                    objectFit: 'cover',
                                                    display: 'block'
                                                }}
                                            />
                                        ) : (
                                            <Play size={14} fill="white" color="white" />
                                        )}
                                    </div>

                                    {/* Title + Season/Episode + Resume CTA */}
                                    <div style={{ position: 'relative', zIndex: 1, minWidth: 0, flex: 1 }}>
                                        <div style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '0.4rem',
                                            minWidth: 0,
                                        }}>
                                            <span style={{
                                                fontSize: '0.84rem',
                                                fontWeight: 700,
                                                color: '#ffffff',
                                                lineHeight: 1.25,
                                                whiteSpace: 'nowrap',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                letterSpacing: '-0.01em',
                                                textShadow: '0 1px 8px rgba(0, 0, 0, 0.65)',
                                                flex: '0 1 auto',
                                                minWidth: 0,
                                            }}>
                                                {lastWatchedEntry.title}
                                            </span>
                                            {isSeries && (
                                                <span style={{
                                                    fontSize: '0.64rem',
                                                    fontWeight: 700,
                                                    color: '#e0f2fe',
                                                    background: 'rgba(56, 189, 248, 0.24)',
                                                    border: '1px solid rgba(125, 211, 252, 0.42)',
                                                    padding: '0.08rem 0.38rem',
                                                    borderRadius: '7px',
                                                    whiteSpace: 'nowrap',
                                                    flexShrink: 0,
                                                    letterSpacing: '0.02em',
                                                    backdropFilter: 'blur(6px)',
                                                }}>
                                                    {`S${seasonNum} E${episodeNum}`}
                                                </span>
                                            )}
                                        </div>

                                        <div style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '0.32rem',
                                            marginTop: '0.16rem',
                                            fontSize: '0.72rem',
                                            fontWeight: 600,
                                            color: 'rgba(255, 255, 255, 0.92)',
                                            textShadow: '0 1px 6px rgba(0, 0, 0, 0.6)',
                                            lineHeight: 1.25,
                                        }}>
                                            <Play size={10} fill="currentColor" strokeWidth={2.5} />
                                            <span>Resume</span>
                                        </div>
                                    </div>

                                    {/* Small Close (X) Button */}
                                    <button
                                        type="button"
                                        onClick={handleDismissResume}
                                        aria-label="Close resume notification"
                                        title="Dismiss"
                                        style={{
                                            position: 'absolute',
                                            top: '7px',
                                            right: '7px',
                                            zIndex: 2,
                                            width: '20px',
                                            height: '20px',
                                            borderRadius: '50%',
                                            border: '1px solid rgba(255, 255, 255, 0.3)',
                                            background: 'rgba(255, 255, 255, 0.12)',
                                            backdropFilter: 'blur(8px)',
                                            WebkitBackdropFilter: 'blur(8px)',
                                            boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.35)',
                                            color: 'rgba(255, 255, 255, 0.9)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            cursor: 'pointer',
                                            padding: 0,
                                            transition: 'background 0.2s ease, color 0.2s ease, transform 0.2s ease',
                                        }}
                                        onMouseEnter={(e) => {
                                            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.22)';
                                            e.currentTarget.style.color = '#ffffff';
                                            e.currentTarget.style.transform = 'scale(1.08)';
                                        }}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.style.background = 'rgba(0, 0, 0, 0.32)';
                                            e.currentTarget.style.color = 'rgba(255, 255, 255, 0.78)';
                                            e.currentTarget.style.transform = 'scale(1)';
                                        }}
                                    >
                                        <X size={11} strokeWidth={2.4} />
                                    </button>
                                </motion.div>
                            );
                        })()}
                    </AnimatePresence>
                </div>
            )}
        </div >
    );
};

export default Hero;
