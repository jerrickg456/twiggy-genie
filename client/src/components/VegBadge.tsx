export function VegBadge({ type }: { type: 'veg' | 'egg' | 'nonveg' | string }) {
  const color =
    type === 'veg'
      ? 'border-[#1BA672]'
      : type === 'egg'
        ? 'border-[#FC8019]'
        : 'border-[#E43B4F]';
  const dot =
    type === 'veg' ? 'bg-[#1BA672]' : type === 'egg' ? 'bg-[#FC8019]' : 'bg-[#E43B4F]';

  return (
    <span
      className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border bg-white ${color}`}
      title={type}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
    </span>
  );
}
