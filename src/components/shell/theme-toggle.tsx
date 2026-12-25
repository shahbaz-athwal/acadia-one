import { MoonIcon, SunIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

const STORAGE_KEY = "acadia-one.theme";

/** Runs before first paint, so a saved dark theme never flashes white. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${STORAGE_KEY}");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export const ThemeToggle = () => (
  <Button
    aria-label="Switch between light and dark"
    onClick={() => {
      const isDark = document.documentElement.classList.toggle("dark");

      try {
        localStorage.setItem(STORAGE_KEY, isDark ? "dark" : "light");
      } catch {
        // The theme still applies to this page without storage.
      }
    }}
    size="icon"
    variant="ghost"
  >
    <SunIcon className="dark:hidden" />
    <MoonIcon className="hidden dark:block" />
  </Button>
);
