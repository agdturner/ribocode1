import React, { useEffect, useState } from 'react';

const ALLOWED = '#viewer-column-A-molstar-container canvas, #viewer-column-B-molstar-container canvas, #generalcontrols-sync-select, [data-movie-transport]';

export default function MovieInteractionShield({ interactive }: { interactive: boolean }) {
    const [holes, setHoles] = useState('');
    useEffect(() => {
        const update = () => {
            const elements = document.querySelectorAll('#viewer-column-A-molstar-container canvas, #viewer-column-B-molstar-container canvas, #generalcontrols-sync-select');
            setHoles([...elements].map(element => {
                const rect = element.getBoundingClientRect();
                return `M${rect.left} ${rect.top}h${rect.width}v${rect.height}h${-rect.width}z`;
            }).join(' '));
        };
        const guard = (event: KeyboardEvent) => {
            if (event.key === 'Tab' || (event.target instanceof Element
                && event.target.closest(interactive ? ALLOWED : '[data-movie-transport]'))) return;
            event.preventDefault();
            event.stopImmediatePropagation();
        };
        const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
        document.querySelectorAll('#viewer-column-A-molstar-container, #viewer-column-B-molstar-container, #generalcontrols-sync-select')
            .forEach(element => observer?.observe(element));
        if (interactive) update();
        window.addEventListener('resize', update);
        window.addEventListener('scroll', update, true);
        document.addEventListener('keydown', guard, true);
        document.addEventListener('keyup', guard, true);
        return () => {
            observer?.disconnect();
            window.removeEventListener('resize', update);
            window.removeEventListener('scroll', update, true);
            document.removeEventListener('keydown', guard, true);
            document.removeEventListener('keyup', guard, true);
        };
    }, [interactive]);
    return <svg aria-hidden="true" style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', pointerEvents: 'none' }}>
        <path d={`M0 0H${window.innerWidth}V${window.innerHeight}H0z ${interactive ? holes : ''}`}
            fill="rgba(0,0,0,0.02)" fillRule="evenodd" style={{ pointerEvents: 'visiblePainted' }} />
    </svg>;
}
