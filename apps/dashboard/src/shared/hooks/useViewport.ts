import {useEffect, useState} from "react";

export function useViewport() {
    const get = () => {
        if (typeof window === "undefined") return "desktop";

        const w = window.innerWidth;

        if (w < 768) return "mobile";
        if (w < 1024) return "tablet";

        return "desktop";
    };

    const [mode, setMode] = useState(get);

    useEffect(() => {
        if (typeof window === "undefined") return;

        const onResize = () => setMode(get());

        onResize();

        window.addEventListener("resize", onResize);
        window.addEventListener("orientationchange", onResize);

        return () => {
            window.removeEventListener("resize", onResize);
            window.removeEventListener("orientationchange", onResize);
        };
    }, []);

    return {
        mode,
        isMobile: mode === "mobile",
        isTablet: mode === "tablet",
        isDesktop: mode === "desktop",
    };
}