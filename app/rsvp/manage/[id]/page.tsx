import { ManageEventPage } from "@/components/rsvp/manage-event";
export const metadata = { title: "Manage engagement RSVP | Tentwala", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <ManageEventPage id={id} />; }
