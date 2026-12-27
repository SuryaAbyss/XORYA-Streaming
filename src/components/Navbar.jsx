import React, { useState, useEffect, useRef } from 'react';
import { Home, Search, Monitor, Film, Bookmark, CheckCircle2, CloudOff } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import SearchModal from './SearchModal';
import GoogleDriveSyncModal from './GoogleDriveSyncModal';
import { useWatchlist } from '../hooks/useWatchlist';
import { createScope, createTimeline, stagger } from 'animejs';
import { isMobileDevice } from '../utils/deviceDetector';


const Navbar = () => {
    const location = useLocation();
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
    const { driveState, syncNowWithDrive, linkWithGoogle, generateSyncCode, useSyncCode, clearCloudError } = useWatchlist();
    const [isTransparent, setIsTransparent] = useState(false);
    const timerRef = useRef(null);
    const [isLogoTransparent, setIsLogoTransparent] = useState(false);
    const logoTimerRef = useRef(null);
    const [hoveredItem, setHoveredItem] = useState(null);

    const checkIsMobile = () => isMobileDevice();

    const [isMobile, setIsMobile] = useState(checkIsMobile);

    useEffect(() => {
        const handleResize = () => {
            setIsMobile(checkIsMobile());
        };
        window.addEventListener('resize', handleResize);
        window.addEventListener('orientationchange', handleResize);
        return () => {
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('orientationchange', handleResize);
        };
    }, []);

    const isActive = (path) => {
        if (!path) return false;
        if (location.pathname === path) return true;
        
        // Active tab matching for watch and details pages
        if (location.pathname.startsWith('/watch/movie') || location.pathname.startsWith('/movie/')) {
            return path === '/movies';
        }
        if (location.pathname.startsWith('/watch/tv') || location.pathname.startsWith('/watch/series') || location.pathname.startsWith('/tv/')) {
            return path === '/series';
        }
        
        return false;
    };


    const startNavTimer = () => {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
            setIsTransparent(true);
        }, 14000);
    };

    const startLogoTimer = () => {
        if (logoTimerRef.current) clearTimeout(logoTimerRef.current);
        logoTimerRef.current = setTimeout(() => {
            setIsLogoTransparent(true);
        }, 14000);
    };

    const startTimers = () => {
        startNavTimer();
        startLogoTimer();
    };

    useEffect(() => {
        startTimers();
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
            if (logoTimerRef.current) clearTimeout(logoTimerRef.current);
        };
    }, []);

    const handleMouseEnter = () => {
        if (timerRef.current) clearTimeout(timerRef.current);
        if (logoTimerRef.current) clearTimeout(logoTimerRef.current);
        setIsTransparent(false);
        setIsLogoTransparent(false);
    };

    const handleMouseLeave = () => {
        startTimers();
    };

    const navItems = [
        { path: '/', icon: Home, label: 'Home' },
        { path: '/movies', icon: Film, label: 'Movies' },
        { path: '/series', icon: Monitor, label: 'TV Shows' },
        { path: '/watchlist', icon: Bookmark, label: 'Watchlist', iconOnly: true },
        { action: 'search', icon: Search, label: 'Search' }
    ];

    const navRef = useRef(null);
    const logoRef = useRef(null);
    const navbarScopeRef = useRef(null);
    const scopeRef = useRef(null);

    // Anime.js Timeline entrance reveal
    useEffect(() => {
        let isScopeCreated = false;

        if (navbarScopeRef.current) {
            scopeRef.current = createScope({ root: navbarScopeRef }).add(self => {
                self.add('playEntrance', () => {
                    console.log('Navbar: playEntrance called inside scope context');
                    const timeline = createTimeline({
                        defaults: {
                            ease: 'out(3)',
                            duration: 800
                        }
                    });

                    // 1. Slide and fade in the navbar container
                    timeline.add(navRef.current, {
                        translateY: isMobile ? [100, 0] : [-100, 0],
                        opacity: [0, 1]
                    });

                    // 2. Stagger nav item pills
                    const items = navRef.current?.querySelectorAll('.nav-item-wrap');
                    if (items && items.length > 0) {
                        timeline.add(items, {
                            opacity: [0, 1],
                            translateY: isMobile ? [20, 0] : [-20, 0],
                            delay: stagger(60)
                        }, '-=600');
                    }

                    // 3. Slide and fade in the logo container
                    timeline.add(logoRef.current, {
                        opacity: [0, 1],
                        translateY: [-20, 0],
                        duration: 700
                    }, '-=500');

                    timeline.play();
                });
            });
            isScopeCreated = true;
        }

        const triggerPlayEntrance = () => {
            if (scopeRef.current && scopeRef.current.methods.playEntrance) {
                scopeRef.current.methods.playEntrance();
            } else {
                if (navRef.current) {
                    navRef.current.style.opacity = '1';
                    navRef.current.style.transform = 'translateY(0)';
                }
                if (logoRef.current) {
                    logoRef.current.style.opacity = '1';
                    logoRef.current.style.transform = 'translateY(0)';
                }
            }
        };

        const handleIntroComplete = () => {
            console.log('Navbar: handleIntroComplete triggered');
            triggerPlayEntrance();
        };

        const isInitial = typeof window !== 'undefined' && !window.XORYA_INITIAL_LOAD_COMPLETE && location.pathname === '/';
        console.log('Navbar: isInitial?', isInitial);

        if (isInitial) {
            window.addEventListener('xorya-intro-complete', handleIntroComplete);
        } else {
            // Play immediately on client route navigations or non-home pages
            triggerPlayEntrance();
        }

        return () => {
            window.removeEventListener('xorya-intro-complete', handleIntroComplete);
            if (isScopeCreated && scopeRef.current) {
                scopeRef.current.revert();
            }
        };
    }, [location.pathname, isMobile]);

    const navbarStyle = isMobile ? {
        backgroundColor: 'rgba(5, 5, 5, 0.92)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        boxShadow: '0 -4px 30px rgba(0, 0, 0, 0.5)',
        border: '1px solid rgba(255, 255, 255, 0.18)',
    } : {
        opacity: isTransparent ? 0.3 : 1,
        backgroundColor: isTransparent ? 'rgba(255, 255, 255, 0.02)' : 'rgba(255, 255, 255, 0.1)',
        backdropFilter: isTransparent ? 'blur(4px)' : 'blur(20px)',
        WebkitBackdropFilter: isTransparent ? 'blur(4px)' : 'blur(20px)',
        boxShadow: isTransparent ? '0 4px 16px rgba(0, 0, 0, 0.05)' : '0 8px 32px rgba(31, 38, 135, 0.15)',
        border: '1px solid rgba(255, 255, 255, 0.18)',
        transition: 'opacity 0.8s ease, background-color 0.8s ease, backdrop-filter 0.8s ease, -webkit-backdrop-filter 0.8s ease, box-shadow 0.8s ease, border-color 0.8s ease',
    };

    if (isMobile) {
        return null;
    }

    return (
        <div ref={navbarScopeRef} style={{ display: 'contents' }}>
            <div
                ref={navRef}
                onMouseEnter={handleMouseEnter}
                onMouseLeave={handleMouseLeave}
                className="navbar-container-glass"
                style={{
                    ...navbarStyle,
                    ...(isMobile ? {} : { alignItems: 'center' }),
                }}
            >
                {navItems.map((item) => {
                    const active = item.path && isActive(item.path);
                    const Icon = item.icon;

                    if (item.action === 'search') {
                        return (
                            <div
                                key="search"
                                className="nav-item-wrap"
                                style={isMobile ? { flex: '1 1 0', display: 'flex', height: '100%' } : undefined}
                            >
                                <button
                                    aria-label="Search"
                                    onClick={() => setIsSearchOpen(true)}
                                    style={isMobile ? {
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flex: '1 1 0',
                                        gap: '4px',
                                        padding: '8px 4px',
                                        height: '100%',
                                        border: 'none',
                                        borderRadius: '0',
                                        background: 'transparent',
                                        color: 'rgba(255, 255, 255, 0.6)',
                                        cursor: 'pointer',
                                    } : {
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        width: '40px',
                                        height: '40px',
                                        borderRadius: '50%',
                                        border: 'none',
                                        background: 'rgba(255, 255, 255, 0.05)',
                                        color: 'rgba(255, 255, 255, 0.8)',
                                        cursor: 'pointer',
                                        transition: 'all 0.3s ease',
                                    }}
                                    onMouseEnter={!isMobile ? (e) => {
                                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.15)';
                                        e.currentTarget.style.color = '#fff';
                                        e.currentTarget.style.transform = 'scale(1.05)';
                                    } : undefined}
                                    onMouseLeave={!isMobile ? (e) => {
                                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
                                        e.currentTarget.style.color = 'rgba(255, 255, 255, 0.8)';
                                        e.currentTarget.style.transform = 'scale(1)';
                                    } : undefined}
                                >
                                    <Icon size={isMobile ? 22 : 18} />
                                    {isMobile && <span className="nav-label">Search</span>}
                                </button>
                            </div>
                        );
                    }

                    if (item.iconOnly) {
                        return (
                            <div
                                key={item.path}
                                className="nav-item-wrap"
                                style={isMobile ? { flex: '1 1 0', display: 'flex', height: '100%' } : undefined}
                            >
                                <Link
                                    to={item.path}
                                    aria-label={item.label}
                                    style={isMobile ? {
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        width: '100%',
                                        height: '100%',
                                        gap: '4px',
                                        padding: '8px 4px',
                                        textDecoration: 'none',
                                        color: active ? '#fff' : 'rgba(255, 255, 255, 0.6)',
                                    } : {
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        width: '40px',
                                        height: '40px',
                                        borderRadius: '50%',
                                        background: active
                                            ? 'rgba(255, 255, 255, 0.15)'
                                            : 'rgba(255, 255, 255, 0.05)',
                                        color: active ? '#fff' : 'rgba(255, 255, 255, 0.8)',
                                        textDecoration: 'none',
                                        transition: 'all 0.3s ease',
                                        boxShadow: active ? '0 0 0 1px rgba(255,255,255,0.15)' : 'none',
                                    }}
                                    onMouseEnter={!isMobile ? (e) => {
                                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.15)';
                                        e.currentTarget.style.color = '#fff';
                                        e.currentTarget.style.transform = 'scale(1.05)';
                                    } : undefined}
                                    onMouseLeave={!isMobile ? (e) => {
                                        e.currentTarget.style.background = active
                                            ? 'rgba(255, 255, 255, 0.15)'
                                            : 'rgba(255, 255, 255, 0.05)';
                                        e.currentTarget.style.color = active ? '#fff' : 'rgba(255, 255, 255, 0.8)';
                                        e.currentTarget.style.transform = 'scale(1)';
                                    } : undefined}
                                >
                                    <Icon size={isMobile ? 22 : 18} />
                                    {isMobile && <span className="nav-label">{item.label}</span>}
                                </Link>
                            </div>
                        );
                    }

                    return (
                        <div
                            key={item.path}
                            className="nav-item-wrap"
                            style={isMobile ? { flex: '1 1 0', display: 'flex', height: '100%' } : undefined}
                        >
                            <Link
                                id={`nav-link-${item.label.toLowerCase()}`}
                                to={item.path}
                                aria-label={item.label}
                                className={`nav-link-pill ${active ? 'active-pill' : ''}`}
                                onMouseEnter={() => !isMobile && setHoveredItem(item.path)}
                                onMouseLeave={() => !isMobile && setHoveredItem(null)}
                                style={isMobile ? {
                                    color: active ? '#fff' : 'rgba(255, 255, 255, 0.55)',
                                    width: '100%',
                                } : {
                                    display: 'flex',
                                    alignItems: 'center',
                                    position: 'relative',
                                    background: 'transparent',
                                    border: '1px solid transparent',
                                    color: active ? '#fff' : 'rgba(255, 255, 255, 0.65)',
                                    padding: '0.5rem 0.8rem',
                                    borderRadius: '30px',
                                    transition: 'color 0.25s ease',
                                }}
                            >
                                <span style={{ position: 'relative', zIndex: 2, display: 'inline-flex', alignItems: 'center' }}>
                                    <Icon size={isMobile ? 22 : 17} />
                                </span>
                                <span 
                                    className="nav-label" 
                                    style={isMobile ? {} : {
                                        position: 'relative',
                                        zIndex: 2,
                                        fontSize: '0.86rem',
                                        fontWeight: '600',
                                        whiteSpace: 'nowrap',
                                        overflow: 'hidden',
                                        display: 'inline-block',
                                        verticalAlign: 'middle',
                                        maxWidth: (active || hoveredItem === item.path) ? '120px' : '0px',
                                        opacity: (active || hoveredItem === item.path) ? 1 : 0,
                                        marginLeft: (active || hoveredItem === item.path) ? '0.4rem' : '0px',
                                        transition: 'max-width 0.25s cubic-bezier(0.25, 0.46, 0.45, 0.94), opacity 0.2s ease, margin-left 0.25s ease'
                                    }}
                                >
                                    {item.label}
                                </span>
                                {active && !isMobile && (
                                    <motion.div
                                        layoutId="navbar-glass-active-pill"
                                        transition={{
                                            type: "spring",
                                            stiffness: 380,
                                            damping: 28
                                        }}
                                        style={{
                                            position: 'absolute',
                                            inset: 0,
                                            borderRadius: '30px',
                                            background: 'rgba(255, 255, 255, 0.16)',
                                            border: '1px solid rgba(255, 255, 255, 0.28)',
                                            boxShadow: '0 4px 18px rgba(0, 0, 0, 0.3), inset 0 1px 1px rgba(255, 255, 255, 0.4)',
                                            backdropFilter: 'blur(12px)',
                                            WebkitBackdropFilter: 'blur(12px)',
                                            pointerEvents: 'none',
                                            zIndex: 1
                                        }}
                                    />
                                )}
                            </Link>
                        </div>
                    );
                })}

                {!isMobile && location.pathname.startsWith('/watchlist') && (
                    <div className="nav-item-wrap">
                        <button
                            type="button"
                            onClick={() => setIsSyncModalOpen(true)}
                            title={driveState.isConnected ? `Synced (${driveState.userProfile?.email || 'Google'})` : 'Not synced with Google account'}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                padding: '0.38rem 0.72rem',
                                borderRadius: '30px',
                                border: driveState.isConnected
                                    ? '1px solid rgba(16, 185, 129, 0.35)'
                                    : '1px solid rgba(239, 68, 68, 0.3)',
                                background: driveState.isConnected
                                    ? 'rgba(16, 185, 129, 0.14)'
                                    : 'rgba(239, 68, 68, 0.12)',
                                color: driveState.isConnected ? '#6ee7b7' : '#fca5a5',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                                transition: 'all 0.25s ease',
                            }}
                            onMouseEnter={(e) => {
                                e.currentTarget.style.transform = 'scale(1.04)';
                            }}
                            onMouseLeave={(e) => {
                                e.currentTarget.style.transform = 'scale(1)';
                            }}
                        >
                            {driveState.isConnected ? (
                                <CheckCircle2 size={14} color="#10B981" />
                            ) : (
                                <CloudOff size={13} color="#F87171" />
                            )}
                            <span>{driveState.isConnected ? 'Synced' : 'Not Connected'}</span>
                        </button>
                    </div>
                )}
            </div>

            <div
                ref={logoRef}
                className="navbar-logo-container"
                style={{
                    pointerEvents: 'auto',
                    opacity: isLogoTransparent ? 0.75 : 1,
                    transition: 'opacity 0.8s ease'
                }}
            >
                <Link to="/" aria-label="XORAYA Home">
                    <img
                        src="/logo.png"
                        alt="XORAYA Logo"
                        width="120"
                        height="40"
                        style={{
                            height: '44px',
                            width: 'auto',
                            objectFit: 'contain',
                            filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.3))',
                            transition: 'transform 0.3s ease'
                        }}
                        onMouseEnter={(e) => {
                            if (!isLogoTransparent) e.currentTarget.style.transform = 'scale(1.05)';
                        }}
                        onMouseLeave={(e) => {
                            if (!isLogoTransparent) e.currentTarget.style.transform = 'scale(1)';
                        }}
                    />
                </Link>
            </div>

            <SearchModal
                isOpen={isSearchOpen}
                onClose={() => setIsSearchOpen(false)}
            />

            <GoogleDriveSyncModal
                isOpen={isSyncModalOpen}
                onClose={() => setIsSyncModalOpen(false)}
                driveState={driveState}
                onSyncNow={syncNowWithDrive}
                linkWithGoogle={linkWithGoogle}
                generateSyncCode={generateSyncCode}
                useSyncCode={useSyncCode}
                clearCloudError={clearCloudError}
            />
        </div>
    );
};

export default Navbar;
