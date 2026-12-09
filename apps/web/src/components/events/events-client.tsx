"use client";

import { CalendarPlus, MapPin, Sparkles, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { Field, NativeSelect } from "@/components/form/controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { LocalTime } from "@/components/local-time";

type EventRow = {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  city: string | null;
  venue: string | null;
  starts_at: string | null;
  capacity: number | null;
  going_count: number;
  my_status: string | null;
  creator_id: string;
};

const CATEGORIES = [
  { value: "trek", label: "Trek" },
  { value: "book_club", label: "Book club" },
  { value: "cooking", label: "Cooking" },
  { value: "volunteering", label: "Volunteering" },
  { value: "sports", label: "Sports" },
  { value: "other", label: "Other" },
];

export function EventsClient({ meId, events: initial }: { meId: string; events: EventRow[] }) {
  const supabase = createClient();
  const router = useRouter();
  const [events, setEvents] = useState(initial);
  const [cityFilter, setCityFilter] = useState<string>("all");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [showCreate, setShowCreate] = useState(false);

  const cities = useMemo(
    () => ["all", ...Array.from(new Set(events.map((e) => e.city).filter(Boolean) as string[]))],
    [events],
  );

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/events/recommend");
        const data = await res.json();
        const map: Record<string, string> = {};
        for (const r of data.recommendations ?? []) if (r.reason) map[r.id] = r.reason;
        setReasons(map);
      } catch {
        /* ignore */
      }
    })();
  }, []);

  async function rsvp(id: string) {
    const { data } = await supabase.rpc("rsvp_to_event", { p_event: id });
    setEvents((prev) =>
      prev.map((e) =>
        e.id === id
          ? {
              ...e,
              my_status: (data as string) ?? "going",
              going_count: data === "going" ? e.going_count + 1 : e.going_count,
            }
          : e,
      ),
    );
  }

  async function cancel(id: string) {
    await supabase.rpc("cancel_rsvp", { p_event: id });
    setEvents((prev) =>
      prev.map((e) =>
        e.id === id
          ? { ...e, my_status: "cancelled", going_count: Math.max(0, e.going_count - (e.my_status === "going" ? 1 : 0)) }
          : e,
      ),
    );
  }

  const recommended = events.filter((e) => reasons[e.id]);
  const filtered = events.filter((e) => cityFilter === "all" || e.city === cityFilter);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <div className="w-48">
          <NativeSelect
            value={cityFilter}
            onChange={setCityFilter}
            options={cities.map((c) => ({ value: c, label: c === "all" ? "All cities" : c }))}
          />
        </div>
        <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
          <CalendarPlus className="h-4 w-4" /> Create event
        </Button>
      </div>

      {showCreate && <CreateEvent meId={meId} onCreated={() => router.refresh()} />}

      {recommended.length > 0 && (
        <div>
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-primary" /> Recommended for you
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {recommended.map((e) => (
              <EventCard key={e.id} e={e} meId={meId} reason={reasons[e.id]} onRsvp={rsvp} onCancel={cancel} />
            ))}
          </div>
        </div>
      )}

      <div>
        <h2 className="mb-2 text-sm font-semibold">All events</h2>
        {filtered.length === 0 ? (
          <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
            No events yet — be the first to create one.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {filtered.map((e) => (
              <EventCard key={e.id} e={e} meId={meId} onRsvp={rsvp} onCancel={cancel} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function EventCard({
  e,
  meId,
  reason,
  onRsvp,
  onCancel,
}: {
  e: EventRow;
  meId: string;
  reason?: string;
  onRsvp: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  const full = e.capacity != null && e.going_count >= e.capacity;
  const joined = e.my_status === "going" || e.my_status === "waitlist";
  const isCreator = e.creator_id === meId;
  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold">{e.title}</h3>
          {e.category && <Badge variant="secondary">{e.category.replace("_", " ")}</Badge>}
        </div>
        {reason && <p className="text-xs text-primary">{reason}</p>}
        {e.description && <p className="text-sm text-muted-foreground">{e.description}</p>}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {e.city && (
            <span className="flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" /> {e.city}
              {e.venue ? ` · ${e.venue}` : ""}
            </span>
          )}
          {e.starts_at && <LocalTime iso={e.starts_at} kind="datetime" />}
          <span className="flex items-center gap-1">
            <Users className="h-3.5 w-3.5" /> {e.going_count}
            {e.capacity != null ? `/${e.capacity}` : ""}
          </span>
        </div>
        <div className="pt-1">
          {joined ? (
            <div className="flex items-center gap-2">
              <Badge variant={e.my_status === "waitlist" ? "warning" : "success"}>
                {e.my_status === "waitlist" ? "Waitlisted" : "Going"}
              </Badge>
              <Button size="sm" variant="ghost" onClick={() => onCancel(e.id)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button size="sm" onClick={() => onRsvp(e.id)}>
              {full ? "Join waitlist" : "RSVP"}
            </Button>
          )}
        </div>
        {isCreator && <Attendees eventId={e.id} />}
      </CardContent>
    </Card>
  );
}

/** Creator-only: who has RSVP'd to this event (RLS: rsvps_creator_select). */
function Attendees({ eventId }: { eventId: string }) {
  const supabase = createClient();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<{ name: string; status: string }[] | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setOpen((v) => !v);
    if (people) return;
    setLoading(true);
    // RLS lets the event creator read their event's rsvps.
    const { data: rsvps } = await supabase
      .from("rsvps")
      .select("user_id, status")
      .eq("event_id", eventId)
      .in("status", ["going", "waitlist"]);
    const ids = (rsvps ?? []).map((r: any) => r.user_id);
    const { data: profs } = ids.length
      ? await supabase.from("profiles").select("id, display_name").in("id", ids)
      : { data: [] as any[] };
    const nameOf = new Map((profs ?? []).map((p: any) => [p.id, p.display_name]));
    setPeople(
      (rsvps ?? []).map((r: any) => ({ name: nameOf.get(r.user_id) ?? "Someone", status: r.status })),
    );
    setLoading(false);
  }

  return (
    <div className="border-t pt-2">
      <button
        type="button"
        onClick={load}
        className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
      >
        <Users className="h-3.5 w-3.5" /> {open ? "Hide attendees" : "See who's coming (host)"}
      </button>
      {open && (
        <div className="mt-2 space-y-1">
          {loading && <p className="text-xs text-muted-foreground">Loading…</p>}
          {people && people.length === 0 && (
            <p className="text-xs text-muted-foreground">No RSVPs yet.</p>
          )}
          {people?.map((p, i) => (
            <div key={i} className="flex items-center justify-between text-xs">
              <span>{p.name}</span>
              <Badge variant={p.status === "waitlist" ? "warning" : "success"}>{p.status}</Badge>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CreateEvent({ meId, onCreated }: { meId: string; onCreated: () => void }) {
  const supabase = createClient();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("trek");
  const [city, setCity] = useState("");
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [capacity, setCapacity] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    if (!title.trim()) return setError("A title is required.");
    setSaving(true);
    setError(null);
    const { error } = await supabase.from("events").insert({
      creator_id: meId,
      title,
      category,
      city: city || null,
      venue: venue || null,
      starts_at: startsAt ? new Date(startsAt).toISOString() : null,
      capacity: capacity ? Number(capacity) : null,
      description: description || null,
      status: "published",
    });
    setSaving(false);
    if (error) return setError(error.message);
    onCreated();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">New meetup</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sunday sunrise trek" />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Category">
            <NativeSelect value={category} onChange={setCategory} options={CATEGORIES} />
          </Field>
          <Field label="City">
            <Input value={city} onChange={(e) => setCity(e.target.value)} />
          </Field>
          <Field label="Venue" optional>
            <Input value={venue} onChange={(e) => setVenue(e.target.value)} />
          </Field>
          <Field label="Capacity" optional>
            <Input type="number" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
          </Field>
          <Field label="Starts at" optional>
            <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </Field>
        </div>
        <Field label="Description" optional>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
        </Field>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button onClick={create} disabled={saving}>
          {saving ? "Creating…" : "Publish event"}
        </Button>
      </CardContent>
    </Card>
  );
}
