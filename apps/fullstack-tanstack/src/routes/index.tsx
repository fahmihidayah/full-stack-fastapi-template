import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowRight, Code2, Layers, ShieldCheck } from "lucide-react"

import { Appearance } from "@/components/Common/Appearance"
import { Footer } from "@/components/Common/Footer"
import { LanguageSwitcher } from "@/components/Common/LanguageSwitcher"
import { Logo } from "@/components/Common/Logo"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import useAuth from "@/features/user/hooks/useAuth"
import { m } from "@/paraglide/messages"

export const Route = createFileRoute("/")({
  component: LandingPage,
  head: () => ({
    meta: [
      {
        title: m.landing_page_title(),
      },
    ],
  }),
})

function LandingPage() {
  const { user } = useAuth()

  const features = [
    {
      icon: ShieldCheck,
      title: m.landing_feature_admin_title(),
      description: m.landing_feature_admin_description(),
    },
    {
      icon: Layers,
      title: m.landing_feature_stack_title(),
      description: m.landing_feature_stack_description(),
    },
    {
      icon: Code2,
      title: m.landing_feature_custom_title(),
      description: m.landing_feature_custom_description(),
    },
  ]

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link to="/" className="flex items-center">
            <Logo asLink={false} />
          </Link>

          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <Appearance />
            {user ? (
              <Button asChild size="sm">
                <Link to="/admin">
                  {m.landing_cta_dashboard()}
                  <ArrowRight className="ml-1.5 h-4 w-4" />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/login">{m.login_submit()}</Link>
                </Button>
                <Button asChild size="sm">
                  <Link to="/signup">{m.landing_cta_get_started()}</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto flex max-w-6xl flex-col items-center px-6 py-24 text-center md:py-32">
          <Badge variant="secondary" className="mb-6">
            {m.landing_badge()}
          </Badge>

          <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl md:text-6xl">
            {m.landing_hero_title()}
          </h1>

          <p className="mt-6 max-w-2xl text-base text-muted-foreground sm:text-lg">
            {m.landing_hero_subtitle()}
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            {user ? (
              <Button asChild size="lg">
                <Link to="/admin">
                  {m.landing_cta_admin()}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild size="lg">
                  <Link to="/signup">
                    {m.landing_cta_get_started()}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link to="/admin">{m.landing_cta_admin()}</Link>
                </Button>
              </>
            )}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-20">
          <div className="grid gap-6 md:grid-cols-3">
            {features.map(({ icon: Icon, title, description }) => (
              <Card key={title} className="bg-card">
                <CardHeader>
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <CardTitle className="text-lg">{title}</CardTitle>
                  <CardDescription className="text-sm leading-relaxed">
                    {description}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-24">
          <div className="flex flex-col items-start justify-between gap-4 rounded-xl border bg-muted/40 p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">
                {m.landing_next_steps_title()}
              </h2>
              <p className="text-sm text-muted-foreground">
                {m.landing_next_steps_description()}
              </p>
            </div>
            <Button asChild variant="outline" className="shrink-0">
              <Link to="/admin">
                {m.landing_cta_admin()}
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  )
}
