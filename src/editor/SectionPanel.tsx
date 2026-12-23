// The operations on sections: mark, place, move, separate and remove.

import { useState } from "react";
import type { JSX } from "react";
import type { SongCommand } from "../song/commands.ts";
import type { Placement, Section, Song } from "../song/model.ts";
import { CommitField } from "../ui/CommitField.tsx";
import type { BarRange } from "./geometry.ts";
import { placementLabel } from "./labels.ts";
import { MarkSectionForm } from "./MarkSectionForm.tsx";
import type { FramePreview } from "./PianoRoll.tsx";
import { PlaceSectionForm } from "./PlaceSectionForm.tsx";
import type { PlaceMode } from "./PlaceSectionForm.tsx";

/** Properties of `SectionPanel`. */
export interface SectionPanelProps {
  song: Song;
  /** The visible bars: the first proposal for a new section. */
  range: BarRange;
  selectedTrackId: string | null;
  /** The selected placement. The parent owns this. */
  placementId: string | null;
  /** Tracks that cannot change. */
  lockedTrackIds?: readonly string[];
  onCommand: (command: SongCommand) => void;
  /** Called with the frame that an open form would make; null when there is none. */
  onPreview: (preview: FramePreview | null) => void;
  onSelectPlacement: (placementId: string | null) => void;
  /** Makes ids for sections and placements. */
  newId: () => string;
}

/** Let the user work with sections. */
export function SectionPanel(props: SectionPanelProps): JSX.Element {
  const { song, placementId } = props;
  // An undo can remove the selected placement before the parent selects another.
  const placement = song.placements.find(({ id }) => id === placementId);
  const section = song.sections.find(({ id }) => id === placement?.sectionId);

  return (
    <div className="ss-section-panel" role="group" aria-label="Sections">
      {placement && section ? (
        // The key closes an open form when another placement is selected.
        <SelectedSection key={placement.id} {...props} placement={placement} section={section} />
      ) : (
        <MarkSection {...props} />
      )}
    </div>
  );
}

/** Show the button that opens the form for a new section, or that form. */
function MarkSection(props: SectionPanelProps): JSX.Element {
  const { song, range, selectedTrackId, lockedTrackIds = [] } = props;
  const { onCommand, onSelectPlacement, newId } = props;
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button type="button" className="ss-button" onClick={() => setIsOpen(true)}>
        Mark section
      </button>
    );
  }
  return (
    <MarkSectionForm
      song={song}
      range={range}
      selectedTrackId={selectedTrackId}
      lockedTrackIds={lockedTrackIds}
      onCommand={onCommand}
      onSelectPlacement={onSelectPlacement}
      onClose={() => setIsOpen(false)}
      newId={newId}
    />
  );
}

/** Properties of `SelectedSection`. */
interface SelectedSectionProps extends SectionPanelProps {
  placement: Placement;
  section: Section;
}

/** Show the selected placement with its operations. */
function SelectedSection(props: SelectedSectionProps): JSX.Element {
  const { song, placement, section, lockedTrackIds = [] } = props;
  const { onCommand, onPreview, onSelectPlacement, newId } = props;
  /** The open form; null if there is none. */
  const [openForm, setOpenForm] = useState<PlaceMode | null>(null);
  const isLocked = section.parts.some(({ trackId }) => lockedTrackIds.includes(trackId));
  const isLinked = song.placements.filter(({ sectionId }) => sectionId === section.id).length > 1;

  /** Send a new name. The field shows the old name again if the text is empty. */
  function rename(name: string): void {
    if (name.trim() !== "") onCommand({ type: "renameSection", sectionId: section.id, name });
  }

  return (
    <>
      <p className="ss-section-panel-title">{placementLabel(song, placement)}</p>
      {isLinked && (
        <p className="ss-section-panel-hint">A change in one copy changes all copies</p>
      )}
      {isLocked && <p className="ss-section-panel-reason">This section has a locked track</p>}
      <CommitField
        label="Section name"
        value={section.name}
        onCommit={rename}
        disabled={isLocked}
      />
      <SectionActions
        placement={placement}
        isLocked={isLocked}
        isLinked={isLinked}
        onOpenForm={setOpenForm}
        onCommand={onCommand}
        onSelectPlacement={onSelectPlacement}
        newId={newId}
      />
      {openForm && (
        <PlaceSectionForm
          // Each form starts with its own bar.
          key={openForm}
          song={song}
          section={section}
          placement={placement}
          mode={openForm}
          isLocked={isLocked}
          onCommand={onCommand}
          onPreview={onPreview}
          onSelectPlacement={onSelectPlacement}
          onClose={() => setOpenForm(null)}
          newId={newId}
        />
      )}
    </>
  );
}

/** Properties of `SectionActions`. */
interface SectionActionsProps
  extends Pick<SectionPanelProps, "onCommand" | "onSelectPlacement" | "newId"> {
  placement: Placement;
  isLocked: boolean;
  /** True if the section has more than one copy. */
  isLinked: boolean;
  onOpenForm: (mode: PlaceMode) => void;
}

/** Show the buttons for the selected placement. */
function SectionActions(props: SectionActionsProps): JSX.Element {
  const { placement, isLocked, isLinked, onOpenForm, onCommand, onSelectPlacement, newId } = props;
  const placementId = placement.id;

  /** Send a command after which the placement does not exist, so select nothing. */
  function removeWith(type: "removeBracket" | "removePlacement"): void {
    onCommand({ type, placementId });
    onSelectPlacement(null);
  }

  /** Show one button that changes the song. */
  function renderChange(label: string, onClick: () => void, isPossible = true): JSX.Element {
    return (
      <button
        type="button"
        className="ss-button"
        disabled={isLocked || !isPossible}
        onClick={onClick}
      >
        {label}
      </button>
    );
  }

  return (
    <div className="ss-section-panel-actions">
      {renderChange("Place a copy", () => onOpenForm("copy"))}
      {renderChange("Move", () => onOpenForm("move"))}
      {renderChange(
        "Make independent",
        () => onCommand({ type: "makeIndependent", placementId, sectionId: newId() }),
        isLinked,
      )}
      {renderChange("Remove bracket", () => removeWith("removeBracket"))}
      {renderChange("Delete copy", () => removeWith("removePlacement"))}
      <button type="button" className="ss-button" onClick={() => onSelectPlacement(null)}>
        Close
      </button>
    </div>
  );
}
