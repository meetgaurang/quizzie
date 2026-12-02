import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { AnswerOf } from "../../quiz/answers";
import type { ViewChoice, ViewQuestionOf } from "../../quiz/view";
import { ChoiceContent, choiceLabel, Hint } from "../shared";

type Props = {
  question: ViewQuestionOf<"ordering">;
  answer: AnswerOf<"ordering"> | null;
  onChange: (answer: AnswerOf<"ordering"> | null) => void;
};

export function Ordering({ question, answer, onChange }: Props) {
  const order = answer?.order ?? question.items.map((item) => item.id);
  const byId = new Map(question.items.map((item) => [item.id, item]));
  const sensors = useSensors(
    useSensor(PointerSensor),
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
        Drag the items into the right order. With a keyboard, focus a handle, press Space, move with the arrow keys and
        press Space again.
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
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-3 rounded-lg border bg-white p-3 ${
        isDragging ? "relative z-10 border-indigo-400 shadow-lg" : "border-slate-200"
      }`}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
        {position}
      </span>
      <ChoiceContent choice={item} />
      <button
        ref={setActivatorNodeRef}
        type="button"
        aria-label={`Move ${choiceLabel(item)}, currently position ${position}`}
        className="ml-auto cursor-grab touch-none rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden="true">
          <circle cx="7" cy="5" r="1.5" />
          <circle cx="13" cy="5" r="1.5" />
          <circle cx="7" cy="10" r="1.5" />
          <circle cx="13" cy="10" r="1.5" />
          <circle cx="7" cy="15" r="1.5" />
          <circle cx="13" cy="15" r="1.5" />
        </svg>
      </button>
    </li>
  );
}
