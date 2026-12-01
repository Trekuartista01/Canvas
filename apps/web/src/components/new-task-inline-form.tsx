import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { plainTextToDoc } from "@canvas/shared";
import { useState } from "react";

/** Quick add on the list page's views: a title and a description, both required. */
export function NewTaskInlineForm({
  isPending,
  onSubmit,
  onCancel,
}: {
  isPending: boolean;
  onSubmit: (task: { title: string; descriptionJson: ReturnType<typeof plainTextToDoc> }) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const ready = Boolean(title.trim() && description.trim());
  return (
    <form
      className="space-y-1"
      data-testid="new-task-inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSubmit({ title: title.trim(), descriptionJson: plainTextToDoc(description) });
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
    >
      <Input
        autoFocus
        required
        value={title}
        placeholder="Task title"
        aria-label="Task title"
        onChange={(e) => setTitle(e.target.value)}
        className="h-7 text-xs"
      />
      <Textarea
        required
        rows={2}
        value={description}
        placeholder="Description (required)"
        aria-label="Task description"
        onChange={(e) => setDescription(e.target.value)}
        className="min-h-12 text-xs md:text-xs"
      />
      <div className="flex gap-1">
        <Button type="submit" size="sm" className="h-6 px-2 text-xs" disabled={isPending || !ready}>
          Add
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-xs"
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
