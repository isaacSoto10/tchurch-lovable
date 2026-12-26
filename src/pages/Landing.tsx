import { motion } from "framer-motion";
import { Capacitor } from "@capacitor/core";
import { Link, Navigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { TchurchLogo } from "@/components/TchurchLogo";
import { useAppAuth } from "@/hooks/useAppAuth";

export default function Landing() {
  const { isLoaded, isSignedIn } = useAppAuth();
  const isNativePlatform = Capacitor.isNativePlatform();

  if (isLoaded && isSignedIn) {
    return <Navigate to="/app" replace />;
  }

  if (isNativePlatform) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-background"
        style={{
          paddingTop: "calc(env(safe-area-inset-top, 0px) + 1.5rem)",
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1.5rem)",
          paddingLeft: "calc(env(safe-area-inset-left, 0px) + 1.5rem)",
          paddingRight: "calc(env(safe-area-inset-right, 0px) + 1.5rem)",
        }}>
        <div className="grid w-full max-w-sm items-center gap-8 text-center md:max-w-4xl md:grid-cols-2 md:gap-12">
          <div>
            <h1><TchurchLogo variant="stacked" size="lg" className="mb-5" /></h1>
            <p className="mx-auto max-w-xs text-base leading-relaxed text-slate-600">
              Planifica tus servicios, organiza los equipos y participa en tu comunidad.
            </p>
          </div>
          <div className="space-y-3">
            <Button asChild className="min-h-[48px] w-full text-base"><Link to="/join-church">Unirme a mi iglesia</Link></Button>
            <Button asChild variant="outline" className="min-h-[48px] w-full bg-card text-base"><Link to="/login">Ya tengo cuenta</Link></Button>
            <div className="border-t pt-5">
              <p className="text-sm text-slate-600">¿Quieres registrar una iglesia nueva?</p>
              <Link className="inline-flex min-h-[44px] items-center text-base font-semibold text-primary underline underline-offset-4" to="/create-church">
                Crear mi iglesia en la web
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6">
      {/* Logo & Branding */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="text-center mb-10"
      >
        <TchurchLogo variant="stacked" size="lg" className="mb-5" />
        <p className="text-muted-foreground text-base max-w-xs md:max-w-xl mx-auto">
          Gestión de iglesia hecha simple. Planifica la alabanza, administra ministerios y fortalece tu comunidad.
        </p>
      </motion.div>

      {/* Action Buttons */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.2 }}
        className="flex flex-col gap-3 w-full max-w-xs md:max-w-sm"
      >
        <Button size="lg" className="w-full text-base" asChild>
          <Link to="/signup">Crear cuenta</Link>
        </Button>
        <Button size="lg" variant="outline" className="w-full text-base" asChild>
          <Link to="/login">Iniciar sesión</Link>
        </Button>
      </motion.div>

      {/* Footer */}
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        className="mt-12 text-xs text-muted-foreground"
      >
        © {new Date().getFullYear()} Tchurch. Todos los derechos reservados.
      </motion.p>
    </div>
  );
}
