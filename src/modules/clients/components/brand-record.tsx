"use client";

import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { ImageUploadSheet } from "@/core/storage/components/image-upload-sheet";
import { EditableRecord, type EditableExtra } from "@/core/ui/composites/editable-record";
import { ErrorText } from "@/core/ui/composites/error-text";
import { possessive } from "@/core/ui/edit/changes";
import { Button } from "@/core/ui/primitives/button";
import { Input } from "@/core/ui/primitives/input";

import { removeClientLogo, setClientLogo, updateBrand } from "../actions/clients";
import {
  type BrandDraft,
  brandChanges,
  brandDraft,
  brandPayload,
  type ColorRow,
  type FontRow,
  hexInput,
  isHex,
  moveRow,
} from "../domain/brand-changes";
import type { ClientBrand } from "../domain/clients";
import {
  BRAND_COLORS_MAX,
  BRAND_FONTS_MAX,
  BRAND_NOTES_MAX,
  BRAND_TONE_MAX,
} from "../domain/limits";

import { ClientLogo } from "./client-logo";
import { LabelledText } from "./labelled-text";

type Field = "toneOfVoice" | "brandNotes";

/**
 * A client's light brand kit (3.4, PRODUCT §4.4) through the edit pattern, one section of its About
 * (the calm Clients, owner 23 Dec 2026): the logo with "Change logo", **the colours beside it** (a chip,
 * a name and its code; a tap copies the code), the fonts on one line, then tone of voice and brand
 * notes. Edit holds the logo's sheet too, and the colours and fonts as rows — a colour picker plus a hex field, add, remove and
 * reorder — in the same draft, Save and named-change confirmation as tone of voice and brand notes
 * (owner decision 2026-09-27, 3B review). These are the basics Staff see on client-labelled tasks
 * (`client_labels`, 4.1).
 */
export function BrandRecord({
  clientId,
  clientName,
  brand,
  canEdit,
}: {
  clientId: string;
  clientName: string;
  brand: ClientBrand;
  canEdit: boolean;
}) {
  const extra: EditableExtra<BrandDraft> = {
    value: brandDraft(brand.colors, brand.fonts),
    first: true,
    changes: (before, after) => brandChanges(possessive(clientName), before, after),
    owns: (key) => /^(colors|fonts)(\.|$)/.test(key),
    edit: ({ value, onChange, errors }) => (
      <>
        <div className="flex flex-wrap items-center gap-4" data-slot="client-logo-editor">
          <ClientLogo fileId={brand.logoFileId} name={clientName} size="lg" />
          <ClientLogoEditor
            clientId={clientId}
            clientName={clientName}
            hasLogo={brand.logoFileId !== null}
          />
        </div>
        <BrandListsEditor value={value} onChange={onChange} errors={errors} />
      </>
    ),
    read: () => null,
  };
  const nothing =
    brand.logoFileId === null &&
    brand.colors.length + brand.fonts.length === 0 &&
    !brand.toneOfVoice &&
    !brand.brandNotes;

  return (
    <EditableRecord<Field, BrandDraft>
      look="section"
      slot="client-brand"
      title="Brand"
      subject={clientName}
      canEdit={canEdit}
      empty={nothing && !canEdit ? "No logo, colours or fonts yet." : undefined}
      read={
        <BrandGlance
          brand={brand}
          clientName={clientName}
          nothing={nothing}
          logo={
            canEdit ? (
              <ClientLogoEditor
                clientId={clientId}
                clientName={clientName}
                hasLogo={brand.logoFileId !== null}
              />
            ) : null
          }
        />
      }
      savedMessage="Brand saved"
      extra={extra}
      fields={[
        {
          name: "toneOfVoice",
          label: "Tone of voice",
          noun: "tone of voice",
          value: brand.toneOfVoice,
          kind: "textarea",
          display: "multiline",
          rows: 3,
          input: { maxLength: BRAND_TONE_MAX },
        },
        {
          name: "brandNotes",
          label: "Brand notes",
          noun: "brand notes",
          value: brand.brandNotes,
          kind: "textarea",
          display: "multiline",
          rows: 4,
          input: { maxLength: BRAND_NOTES_MAX },
        },
      ]}
      onSave={(values, draft) => updateBrand({ clientId, ...values, ...brandPayload(draft) })}
    />
  );
}

async function copyHex(row: Pick<ColorRow, "name" | "hex">) {
  try {
    await navigator.clipboard.writeText(row.hex);
    toast.success(`Copied ${row.hex}`, { description: row.name });
  } catch {
    toast.error("Could not copy", { description: `The hex value is ${row.hex}.` });
  }
}

/**
 * Read mode: the logo with its own button, the colours with their codes (a tap copies one), the fonts,
 * then the words under their labels.
 */
function BrandGlance({
  brand,
  clientName,
  nothing,
  logo,
}: {
  brand: ClientBrand;
  clientName: string;
  nothing: boolean;
  /** "Change logo" / "Add logo", for whoever may edit. */
  logo: ReactNode;
}) {
  const fonts = brand.fonts
    .map((font) => (font.usage ? `${font.family} (${font.usage})` : font.family))
    .join(", ");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex min-w-0 flex-wrap items-center gap-3">
          <ClientLogo fileId={brand.logoFileId} name={clientName} size="lg" />
          {logo}
        </span>
        {nothing ? (
          <span className="text-muted-foreground">No logo, colours or fonts yet.</span>
        ) : null}
        {brand.colors.length > 0 ? (
          <ul
            data-slot="brand-colors"
            aria-label="Colours"
            className="flex min-w-0 flex-wrap gap-x-3 gap-y-1"
          >
            {brand.colors.map((row, index) => (
              <li key={`${index}-${row.hex}`} className="min-w-0">
                <button
                  type="button"
                  data-slot="brand-color"
                  aria-label={`${row.name} ${row.hex}. Copy the hex value`}
                  onClick={() => void copyHex(row)}
                  className="pressable focus-visible:ring-ring flex min-h-11 max-w-full min-w-11 items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 md:min-h-(--button-h)"
                >
                  <span
                    aria-hidden
                    data-slot="swatch"
                    className="border-border size-7 shrink-0 rounded-full border"
                    style={{ backgroundColor: row.hex }}
                  />
                  <span className="flex min-w-0 flex-col text-xs">
                    <span className="break-words">{row.name}</span>
                    <span className="text-muted-foreground font-mono">{row.hex}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {fonts ? (
        <p data-slot="brand-fonts" className="break-words">
          {fonts}
          <span className="text-muted-foreground"> · fonts</span>
        </p>
      ) : null}
      <LabelledText slot="brand-tone" label="Tone of voice" text={brand.toneOfVoice} />
      <LabelledText slot="brand-notes" label="Brand notes" text={brand.brandNotes} />
    </div>
  );
}

let nextKey = 0;
const newKey = (prefix: string) => `${prefix}-new-${(nextKey += 1)}`;

function errorFor(errors: Record<string, string[]>, key: string): string | undefined {
  return errors[key]?.[0];
}

/** Up, down and remove for one row: neutral icon buttons (a removal is only a draft until Save). */
function RowTools({
  index,
  count,
  what,
  onMove,
  onRemove,
}: {
  index: number;
  count: number;
  what: string;
  onMove: (by: number) => void;
  onRemove: () => void;
}) {
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Move ${what} up`}
        disabled={index === 0}
        onClick={() => onMove(-1)}
      >
        <ArrowUpIcon aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Move ${what} down`}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
      >
        <ArrowDownIcon aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Remove ${what}`}
        onClick={onRemove}
      >
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}

/** Edit mode: the colour rows and the font rows, each with add, remove and reorder. */
function BrandListsEditor({
  value,
  onChange,
  errors,
}: {
  value: BrandDraft;
  onChange: (next: BrandDraft) => void;
  errors: Record<string, string[]>;
}) {
  const setColors = (colors: ColorRow[]) => onChange({ ...value, colors });
  const setFonts = (fonts: FontRow[]) => onChange({ ...value, fonts });
  const editColor = (index: number, patch: Partial<ColorRow>) =>
    setColors(value.colors.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  const editFont = (index: number, patch: Partial<FontRow>) =>
    setFonts(value.fonts.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  const colorsError = errorFor(errors, "colors");
  const fontsError = errorFor(errors, "fonts");

  return (
    <>
      <fieldset data-slot="brand-colors-editor" className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Colours</legend>
        {value.colors.length === 0 ? (
          <p className="text-muted-foreground text-sm">No colours yet</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {value.colors.map((row, index) => {
              const what = `colour ${index + 1}`;
              const nameError = errorFor(errors, `colors.${index}.name`);
              const hexError = errorFor(errors, `colors.${index}.hex`);
              return (
                <li
                  key={row.key}
                  data-slot="brand-color-row"
                  className="flex flex-col gap-2 rounded-lg border p-2"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={`Colour ${index + 1} picker`}
                      value={isHex(row.hex) ? row.hex.toLowerCase() : "#000000"}
                      onChange={(event) => editColor(index, { hex: hexInput(event.target.value) })}
                      className="border-control-border size-11 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5 text-base"
                    />
                    <Input
                      aria-label={`Colour ${index + 1} name`}
                      placeholder="Name, like Primary"
                      value={row.name}
                      maxLength={60}
                      aria-invalid={nameError ? true : undefined}
                      onChange={(event) => editColor(index, { name: event.target.value })}
                      className="min-w-0 flex-1"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      aria-label={`Colour ${index + 1} hex`}
                      placeholder="e.g. #E11D48"
                      value={row.hex}
                      autoComplete="off"
                      spellCheck={false}
                      aria-invalid={hexError ? true : undefined}
                      onChange={(event) => editColor(index, { hex: hexInput(event.target.value) })}
                      className="w-32 font-mono"
                    />
                    <RowTools
                      index={index}
                      count={value.colors.length}
                      what={what}
                      onMove={(by) => setColors(moveRow(value.colors, index, by))}
                      onRemove={() => setColors(value.colors.filter((_, at) => at !== index))}
                    />
                  </div>
                  {nameError ? <ErrorText>{nameError}</ErrorText> : null}
                  {hexError ? <ErrorText>{hexError}</ErrorText> : null}
                </li>
              );
            })}
          </ol>
        )}
        {colorsError ? <ErrorText>{colorsError}</ErrorText> : null}
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          disabled={value.colors.length >= BRAND_COLORS_MAX}
          onClick={() =>
            setColors([...value.colors, { key: newKey("c"), name: "", hex: "#000000" }])
          }
        >
          <PlusIcon aria-hidden />
          Add colour
        </Button>
      </fieldset>

      <fieldset data-slot="brand-fonts-editor" className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Fonts</legend>
        {value.fonts.length === 0 ? (
          <p className="text-muted-foreground text-sm">No fonts yet</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {value.fonts.map((row, index) => {
              const what = `font ${index + 1}`;
              const familyError = errorFor(errors, `fonts.${index}.family`);
              const usageError = errorFor(errors, `fonts.${index}.usage`);
              return (
                <li
                  key={row.key}
                  data-slot="brand-font-row"
                  className="flex flex-col gap-2 rounded-lg border p-2"
                >
                  <Input
                    aria-label={`Font ${index + 1} name`}
                    placeholder="Font name, like Inter"
                    value={row.family}
                    maxLength={80}
                    aria-invalid={familyError ? true : undefined}
                    onChange={(event) => editFont(index, { family: event.target.value })}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      aria-label={`Font ${index + 1} note`}
                      placeholder="Note (optional), like headings"
                      value={row.usage}
                      maxLength={80}
                      aria-invalid={usageError ? true : undefined}
                      onChange={(event) => editFont(index, { usage: event.target.value })}
                      className="min-w-0 flex-1 basis-40"
                    />
                    <RowTools
                      index={index}
                      count={value.fonts.length}
                      what={what}
                      onMove={(by) => setFonts(moveRow(value.fonts, index, by))}
                      onRemove={() => setFonts(value.fonts.filter((_, at) => at !== index))}
                    />
                  </div>
                  {familyError ? <ErrorText>{familyError}</ErrorText> : null}
                  {usageError ? <ErrorText>{usageError}</ErrorText> : null}
                </li>
              );
            })}
          </ol>
        )}
        {fontsError ? <ErrorText>{fontsError}</ErrorText> : null}
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          disabled={value.fonts.length >= BRAND_FONTS_MAX}
          onClick={() => setFonts([...value.fonts, { key: newKey("f"), family: "", usage: "" }])}
        >
          <PlusIcon aria-hidden />
          Add font
        </Button>
      </fieldset>
    </>
  );
}

/**
 * The logo (3.3's upload protocol, kickoff 3 decision 11): ≤ 5 MB PNG / JPEG / WebP / SVG (an SVG
 * sanitised); the original is kept and the browser makes the preview lists show. Its own sheet over
 * the brand's Edit, saved at once by its own Save, so what was typed around it stays.
 */
function ClientLogoEditor({
  clientId,
  clientName,
  hasLogo,
}: {
  clientId: string;
  clientName: string;
  hasLogo: boolean;
}) {
  return (
    <ImageUploadSheet
      purpose="logo"
      title={`${clientName} logo`}
      triggerLabel={hasLogo ? "Change logo" : "Add logo"}
      saveLabel="Save logo"
      removeLabel="Remove logo"
      hasCurrent={hasLogo}
      onSave={({ fileId }) => setClientLogo({ clientId, fileId })}
      onRemove={() => removeClientLogo({ clientId })}
    />
  );
}
