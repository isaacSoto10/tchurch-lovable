import { Browser } from "@capacitor/browser";
import { ArrowLeft, ExternalLink, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { TchurchLogo } from "@/components/TchurchLogo";
import { Button } from "@/components/ui/button";
import { useAppAuth } from "@/hooks/useAppAuth";
import { churchCreationUrl, hasAccessHistory } from "@/lib/churchAccess";
import { useChurch } from "@/providers/ChurchProvider";

export function ChurchCreationHandoff() {
  const { userId } = useAppAuth();
  return <CreationForAccount key={userId ?? "visitor"} />;
}

function CreationForAccount() {
  const { isSignedIn } = useAppAuth();
  const { refreshCreatedChurch, loading } = useChurch();
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);
  const [opened, setOpened] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(true);
  const browserActive = useRef(false);
  const pending = useRef<AbortController | null>(null);
  const [chooseChurch, setChooseChurch] = useState(false);

  const refreshMembership = useCallback(async (automatic: boolean) => {
    if (!isSignedIn || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setRefreshing(true);
    setError("");
    try {
      const result = await refreshCreatedChurch(request.signal);
      if (!active.current || request.signal.aborted) return;
      if (result === "selected") navigate("/app", { replace: true });
      if (result === "ambiguous") setChooseChurch(true);
      if (result === "unchanged" && !automatic) {
        setError("No encontramos una iglesia nueva. Comprueba que usaste el mismo correo en la web.");
      }
    } catch {
      if (active.current) setError("No pudimos actualizar tus iglesias. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      pending.current = null;
      if (active.current) setRefreshing(false);
    }
  }, [refreshCreatedChurch, isSignedIn, navigate]);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; pending.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!isSignedIn) return;
    let listening = true;
    function resume() {
      if (!listening || !browserActive.current) return;
      browserActive.current = false;
      void refreshMembership(true);
    }
    const listener = Browser.addListener("browserFinished", resume);
    return () => {
      listening = false;
      void listener.then(handle => handle.remove());
    };
  }, [isSignedIn, refreshMembership]);

  async function openWebsite() {
    if (opening || refreshing) return;
    setOpening(true);
    setError("");
    browserActive.current = true;
    try {
      await Browser.open({ url: churchCreationUrl });
      if (active.current) setOpened(true);
    } catch {
      browserActive.current = false;
      if (active.current) setError("No pudimos abrir tchurchapp.com. Revisa tu conexión y vuelve a intentarlo.");
    } finally {
      if (active.current) setOpening(false);
    }
  }

  return (
    <div className="flex min-h-svh flex-col bg-background"
      style={{
        paddingTop: "calc(env(safe-area-inset-top, 0px) + 1rem)",
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)",
        paddingLeft: "calc(env(safe-area-inset-left, 0px) + 1rem)",
        paddingRight: "calc(env(safe-area-inset-right, 0px) + 1rem)",
      }}>
      <header className="mx-auto flex w-full max-w-lg items-center justify-between">
        <Button variant="outline" className="h-[44px]" onClick={() => hasAccessHistory() ? navigate(-1) : navigate(isSignedIn ? "/app" : "/", { replace: true })}>
          <ArrowLeft aria-hidden /> Volver
        </Button>
        <TchurchLogo size="sm" wordPurple />
      </header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center py-6">
        <div className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight">Crea tu iglesia en la web</h1>
            <p className="text-base leading-relaxed text-slate-700">
              {isSignedIn
                ? "Entra en tchurchapp.com con el mismo correo de esta cuenta. Al volver, actualizaremos tus iglesias."
                : "Registra tu iglesia en tchurchapp.com. Después vuelve a la app e inicia sesión con el mismo correo."}
            </p>
          </div>
          {chooseChurch && <div role="status">
            <p className="text-sm text-slate-700">Revisa tus iglesias y elige cuál quieres abrir.</p>
            <Link to="/app/settings" className="inline-flex min-h-[44px] items-center font-semibold text-primary underline">Elegir iglesia en Ajustes</Link>
          </div>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <Button className="min-h-[48px] w-full" onClick={openWebsite} disabled={opening || refreshing || (isSignedIn && loading)}>
            {opening ? <Loader2 className="animate-spin" /> : <ExternalLink aria-hidden />}
            {opening ? "Abriendo…" : "Continuar en tchurchapp.com"}
          </Button>
          {isSignedIn ? (
            <Button className="min-h-[44px] w-full" variant="outline" disabled={opening || refreshing || (isSignedIn && loading)} onClick={() => void refreshMembership(false)}>
              {refreshing ? "Actualizando…" : "Actualizar mis iglesias"}
            </Button>
          ) : (
            <Button variant="outline" asChild className="min-h-[44px] w-full"><Link to="/login">{opened ? "Iniciar sesión en la app" : "Ya tengo cuenta"}</Link></Button>
          )}
          <div className="border-t pt-3 text-center">
            <p className="text-sm text-slate-600">¿Te invitaron a una iglesia?</p>
            <Link className="inline-flex min-h-[44px] items-center font-semibold text-primary underline" to="/join-church">Usar código de iglesia</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
