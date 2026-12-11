// Hash routes (#/guests, ...), so the app works on any static host with no rewrite rules.
// Invariant: every page in NAV has a component in App's PAGES map.
import { useEffect, useState } from "react";

export const NAV = [
  { path: "home", label: "Home" },
  { path: "guests", label: "Guests" },
  { path: "functions", label: "Functions" },
  { path: "stay", label: "Travel & stay" },
  { path: "vendors", label: "Vendors & money" },
  { path: "tasks", label: "Tasks" },
  { path: "shagun", label: "Shagun" },
] as const;

export type PagePath = (typeof NAV)[number]["path"];

function read(): PagePath {
  const p = location.hash.replace(/^#\/?/, "").split("/")[0];
  return (NAV.find((n) => n.path === p)?.path ?? "home") as PagePath;
}

export function useRoute(): PagePath {
  const [route, setRoute] = useState<PagePath>(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}
