import { Link } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { m } from "@/paraglide/messages"

const NotFound = () => {
  return (
    <div
      className="flex min-h-screen items-center justify-center flex-col p-4"
      data-testid="not-found"
    >
      <div className="flex items-center z-10">
        <div className="flex flex-col ml-4 items-center justify-center p-4">
          <span className="text-6xl md:text-8xl font-bold leading-none mb-4">
            404
          </span>
          <span className="text-2xl font-bold mb-2">{m.error_oops()}</span>
        </div>
      </div>

      <p className="text-lg text-muted-foreground mb-4 text-center z-10">
        {m.not_found_description()}
      </p>
      <div className="z-10">
        <Link to="/admin">
          <Button className="mt-4">{m.not_found_go_back()}</Button>
        </Link>
      </div>
    </div>
  )
}

export default NotFound
