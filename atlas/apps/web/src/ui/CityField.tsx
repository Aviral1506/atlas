import type { Place } from "@atlas/data";
import { toPlace, type City } from "@atlas/places";
import { useEffect, useId, useRef, useState } from "react";
import { searchCities } from "../cities.ts";
import { PinIcon } from "./icons.tsx";

const countries = new Intl.DisplayNames(["en"], { type: "region" });
export const whereIs = (city: { region?: string; countryCode?: string }): string =>
  [city.region, city.countryCode && countries.of(city.countryCode)].filter(Boolean).join(", ");

interface Props {
  label: string;
  value?: Place;
  autoFocus?: boolean;
  /** The country the trip is already in, which need not be repeated. */
  countryBefore?: string;
  onChange: (place: Place | undefined) => void;
  /** Ask the user to click the map, for places not in the city list. */
  onPlaceOnMap: (name: string) => void;
}

export function CityField({ label, value, autoFocus, countryBefore, onChange, onPlaceOnMap }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(value?.name ?? "");
  const [found, setFound] = useState<{ query: string; cities: City[]; failed?: boolean }>({ query: "", cities: [] });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const query = text.trim();

  const [last, setLast] = useState(value);
  if (value !== last) {
    setLast(value);
    if (value) setText(value.name);
  }

  useEffect(() => {
    if (autoFocus) input.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  useEffect(() => {
    if (!open || !query) return;
    let current = true;
    searchCities(query).then(
      (cities) => { if (current) { setFound({ query, cities }); setActive(0); } },
      () => { if (current) setFound({ query, cities: [], failed: true }); },
    );
    return () => { current = false; };
  }, [open, query]);

  const where = value && whereIs({ region: value.region, countryCode: value.countryCode === countryBefore ? undefined : value.countryCode });
  const ready = found.query === query;
  const showing = open && query !== "" && (ready || found.cities.length > 0);
  const options = found.cities.length + 1;
  const choose = (index: number) => {
    setOpen(false);
    const city = found.cities[index];
    if (city) {
      setText(city.name);
      onChange(toPlace(city));
    } else onPlaceOnMap(query);
  };

  return (
    <div className="city-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id} ref={input} type="text" role="combobox" autoComplete="off" spellCheck={false} placeholder="City or town"
        aria-expanded={showing} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={showing ? `${id}-${active}` : undefined}
        value={text}
        onChange={(event) => { setText(event.target.value); setOpen(true); if (value) onChange(undefined); }}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && showing) { event.stopPropagation(); setOpen(false); }
          if (!showing) return;
          if (event.key === "ArrowDown") { event.preventDefault(); setActive((active + 1) % options); }
          if (event.key === "ArrowUp") { event.preventDefault(); setActive((active + options - 1) % options); }
          if (event.key === "Enter" && ready) { event.preventDefault(); choose(active); }
        }}
      />
      {where && <span className="city-where">{where}</span>}
      {showing && (
        <ul id={`${id}-list`} role="listbox" aria-label="Matching cities" onMouseDown={(event) => event.preventDefault()}>
          {found.cities.map((city, i) => (
            <li key={city.geonameId} id={`${id}-${i}`} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => choose(i)}>
              <strong>{city.name}</strong> <span>{whereIs(city)}</span>
            </li>
          ))}
          {found.failed && <li className="city-note" role="presentation">The city list did not load. Check your connection, or place it yourself.</li>}
          <li id={`${id}-${options - 1}`} role="option" aria-selected={active === options - 1} className="city-pin" onMouseEnter={() => setActive(options - 1)} onClick={() => choose(options - 1)}>
            <PinIcon /> <strong>Point to “{query}” on the map</strong>
          </li>
        </ul>
      )}
    </div>
  );
}
