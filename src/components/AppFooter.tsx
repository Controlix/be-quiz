import pkg from "../../package.json";

export function AppFooter() {
  return (
    <footer className="mt-auto px-4 pt-2 pb-6 text-center text-[11px] text-slate-400">
      v{pkg.version}
    </footer>
  );
}
