import { GuestPage } from "@/components/rsvp/guest-page";
export const metadata = { title: "You’re invited | Tentwala", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <GuestPage id={id} />; }
