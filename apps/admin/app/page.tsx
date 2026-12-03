import { Logo } from "@trame/ui";
import { requireConsole } from "@/lib/session";

export default async function Home() {
  await requireConsole();
  return <main className="content"><Logo tag="Console" inverse /><p>Console en construction.</p></main>;
}
