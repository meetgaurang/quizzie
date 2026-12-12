import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { AnswerOf, ViewChoice, ViewQuestionOf } from "@quizzie/contract";
import { ChoiceContent, choiceLabel, Hint } from "./shared";

type Props = {
  question: ViewQuestionOf<"ordering">;
  answer: AnswerOf<"ordering"> | null;
  onChange: (answer: AnswerOf<"ordering"> | null) => void;
};

export function Ordering({ question, answer, onChange }: Props) {
  const order = answer?.order ?? question.items.map((item) => item.id);
  const byId = new Map(question.items.map((item) => [item.id, item]));
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = order.indexOf(String(active.id));
    const to = order.indexOf(String(over.id));
    onChange({ type: "ordering", order: arrayMove(order, from, to) });
  };

  return (
    <div className="grid gap-3">
      <Hint>
        Drag the items into the right order. On a touch screen, press and hold an item first. With a keyboard, focus an
        item, press Space, move it with the arrow keys and press Space again.
      </Hint>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          <ol className="grid gap-2">
            {order.map((id, index) => {
              const item = byId.get(id);
              return item ? <SortableItem key={id} item={item} position={index + 1} /> : null;
            })}
          </ol>
        </SortableContext>
      </DndContext>
    </div>
  );
}

function SortableItem({ item, position }: { item: ViewChoice; position: number }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex cursor-grab touch-manipulation select-none items-center gap-3 rounded-lg border bg-card p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing ${
        isDragging ? "relative z-10 border-primary shadow-lg" : "hover:bg-muted/50"
      }`}
      {...attributes}
      {...listeners}
      aria-label={`${choiceLabel(item)}, position ${position}. Press Space to move it.`}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
        {position}
      </span>
      <ChoiceContent choice={item} />
      <svg
        viewBox="0 0 20 20"
        className="ml-auto h-5 w-5 shrink-0 text-muted-foreground"
        fill="currentColor"
        aria-hidden="true"
      >
        <circle cx="7" cy="5" r="1.5" />
        <circle cx="13" cy="5" r="1.5" />
        <circle cx="7" cy="10" r="1.5" />
        <circle cx="13" cy="10" r="1.5" />
        <circle cx="7" cy="15" r="1.5" />
        <circle cx="13" cy="15" r="1.5" />
      </svg>
    </li>
  );
}
