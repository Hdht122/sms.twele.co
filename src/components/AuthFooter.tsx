export function AuthFooter() {
  return (
    <footer className="pt-2 text-center space-y-1 select-none">
      <p className="text-xs font-medium text-slate-600 leading-relaxed">
        &copy; 2026 TweleSMS. All rights reserved.
      </p>
      <p className="text-[11px] font-medium text-slate-500 flex items-center justify-center gap-2">
        <span>Terms</span>
        <span aria-hidden="true">&middot;</span>
        <span>Privacy</span>
      </p>
    </footer>
  );
}
