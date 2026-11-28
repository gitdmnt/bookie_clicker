/** Flaticon UIcons (regular-rounded) のアイコン。name は `fi-rr-` に続く名前。 */
export const Icon = ({ name }: { name: string }) => (
  <i
    className={`fi fi-rr-${name} inline-block align-[-0.125em]`}
    aria-hidden="true"
  />
);
