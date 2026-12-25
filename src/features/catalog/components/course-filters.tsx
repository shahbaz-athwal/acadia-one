import { useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { filterOptionsQuery } from "@/features/catalog/api/catalog";
import { countFilters } from "@/features/catalog/search-params";
import type { CourseSearch } from "@/features/catalog/search-params";
import { useActiveSchedule } from "@/features/schedule/components/use-active-schedule";
import { formatTerm, formatTime, LONG_DAYS } from "@/lib/format";

const WEEKDAYS = [1, 2, 3, 4, 5];
const DAY_INITIALS = ["Su", "M", "T", "W", "Th", "F", "Sa"];
const LEVELS = [1, 2, 3, 4, 5];
const HOUR = 60;
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

const ANY = "any";

interface Option {
  readonly label: string;
  readonly value: string;
}

const FilterCombobox = ({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: string | undefined) => void;
  options: readonly Option[];
  value: string | undefined;
}) => (
  <Combobox
    items={options}
    onValueChange={(option) => {
      onChange(option?.value);
    }}
    value={options.find((option) => option.value === value) ?? null}
  >
    <ComboboxInput aria-label={label} placeholder="Any" showClear />
    <ComboboxPopup>
      <ComboboxEmpty>No match.</ComboboxEmpty>
      <ComboboxList>
        {(option: Option) => (
          <ComboboxItem key={option.value} value={option}>
            {option.label}
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxPopup>
  </Combobox>
);

const FilterGroup = ({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) => (
  <div className="flex flex-col gap-2">
    <h3 className="text-sm font-medium">{title}</h3>
    {children}
  </div>
);

const TimeSelect = ({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: number | undefined) => void;
  value: number | undefined;
}) => {
  const times = HOURS.map((hour) => hour * HOUR);
  // A link can hold a time that is not on the hour.
  const choices =
    value === undefined || times.includes(value)
      ? times
      : [...times, value].toSorted((left, right) => left - right);
  const items = [
    { label: "Any", value: ANY },
    ...choices.map((time) => ({
      label: formatTime(time),
      value: String(time),
    })),
  ];

  return (
    <Select
      items={items}
      onValueChange={(next) => {
        onChange(next === ANY || next === null ? undefined : Number(next));
      }}
      value={value === undefined ? ANY : String(value)}
    >
      <SelectTrigger aria-label={label} className="min-w-0 flex-1">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

const FilterCheckbox = ({
  id,
  isChecked,
  label,
  onChange,
}: {
  id: string;
  isChecked: boolean;
  label: string;
  onChange: (isChecked: true | undefined) => void;
}) => (
  <div className="flex items-center gap-2">
    <Checkbox
      checked={isChecked}
      id={id}
      onCheckedChange={(checked) => {
        onChange(checked || undefined);
      }}
    />
    <Label htmlFor={id}>{label}</Label>
  </div>
);

export const CourseFilters = ({
  search,
  term,
}: {
  search: CourseSearch;
  term: string;
}) => {
  const navigate = useNavigate({ from: "/courses/" });
  const { data } = useSuspenseQuery(filterOptionsQuery());
  const { active } = useActiveSchedule(term);
  const hasSchedule = (active?.entries.length ?? 0) > 0;
  const activeSearch = hasSchedule ? search : { ...search, fits: undefined };
  // The page can hold these twice: next to the results and in the sheet.
  const idPrefix = useId();
  const update = (changes: Partial<CourseSearch>) => {
    void navigate({
      replace: true,
      resetScroll: false,
      search: (previous) => ({ ...previous, ...changes, page: undefined }),
    });
  };
  const termItems = [
    ...data.terms
      .toReversed()
      .map(({ code, name }) => ({ label: formatTerm(name), value: code })),
    { label: "All courses, any term", value: "all" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <FilterGroup title="Term">
        <Select
          items={termItems}
          onValueChange={(value) => {
            update({ term: value ?? undefined });
          }}
          value={term}
        >
          <SelectTrigger aria-label="Term">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {termItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterGroup>

      <FilterGroup title="Subject">
        <FilterCombobox
          label="Subject"
          onChange={(value) => {
            update({ dept: value === undefined ? undefined : [value] });
          }}
          options={data.departments
            .filter(
              ({ prefix, terms }) =>
                term === "all" ||
                terms.includes(term) ||
                prefix === search.dept?.[0]
            )
            .map(({ name, prefix }) => ({
              label: `${name} (${prefix})`,
              value: prefix,
            }))}
          value={search.dept?.[0]}
        />
      </FilterGroup>

      <FilterGroup title="Instructor">
        <FilterCombobox
          label="Instructor"
          onChange={(value) => {
            update({ prof: value });
          }}
          options={data.professors.map(({ id, name }) => ({
            label: name,
            value: id,
          }))}
          value={search.prof}
        />
      </FilterGroup>

      <FilterGroup title="Year level">
        <ToggleGroup
          aria-label="Year level"
          multiple
          onValueChange={(value) => {
            update({
              level: value.length > 0 ? value.map(Number) : undefined,
            });
          }}
          value={(search.level ?? []).map(String)}
          variant="outline"
        >
          {LEVELS.map((level) => (
            <ToggleGroupItem
              aria-label={`${level}000 level${level === 5 ? " and up" : ""}`}
              key={level}
              value={String(level)}
            >
              {level === 5 ? "5+" : level}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FilterGroup>

      <FilterGroup title="Only on these days">
        <ToggleGroup
          aria-label="Days"
          multiple
          onValueChange={(value) => {
            update({ days: value.length > 0 ? value.map(Number) : undefined });
          }}
          value={(search.days ?? []).map(String)}
          variant="outline"
        >
          {WEEKDAYS.map((day) => (
            <ToggleGroupItem
              aria-label={LONG_DAYS[day]}
              key={day}
              value={String(day)}
            >
              {DAY_INITIALS[day]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FilterGroup>

      <FilterGroup title="Between">
        <div className="flex items-center gap-2">
          <TimeSelect
            label="Starts after"
            onChange={(value) => {
              update({ from: value });
            }}
            value={search.from}
          />
          <span className="text-muted-foreground text-sm">and</span>
          <TimeSelect
            label="Ends before"
            onChange={(value) => {
              update({ to: value });
            }}
            value={search.to}
          />
        </div>
      </FilterGroup>

      <div className="flex flex-col gap-3">
        {hasSchedule ? (
          <FilterCheckbox
            id={`${idPrefix}fits`}
            isChecked={search.fits ?? false}
            label="Fits my schedule"
            onChange={(fits) => {
              update({ fits });
            }}
          />
        ) : null}
        <FilterCheckbox
          id={`${idPrefix}noreq`}
          isChecked={search.noreq ?? false}
          label="No prerequisites"
          onChange={(noreq) => {
            update({ noreq });
          }}
        />
        {data.hasSeatCounts || search.open ? (
          <FilterCheckbox
            id={`${idPrefix}open`}
            isChecked={search.open ?? false}
            label="Hide full sections"
            onChange={(open) => {
              update({ open });
            }}
          />
        ) : null}
      </div>

      {countFilters(activeSearch) > 0 ? (
        <Button
          onClick={() => {
            void navigate({
              replace: true,
              resetScroll: false,
              search: { q: search.q, sort: search.sort, term: search.term },
            });
          }}
          variant="outline"
        >
          Clear filters
        </Button>
      ) : null}
    </div>
  );
};
