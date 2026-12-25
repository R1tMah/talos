import styles from "./AddFoodSheet.module.css";

/**
 * Five placeholder rows, one per USDA result the list shows before See more, so the sheet
 * keeps its size while a search runs. Each bar sits in the same text box as a real row's
 * name and detail, so the rows come out exactly as tall.
 */
export function CatalogSkeleton() {
  return (
    <ul className={`card ${styles.list}`} aria-hidden="true">
      {["62%", "48%", "70%", "55%", "40%"].map((w) => (
        <li key={w}>
          <span className={styles.row}>
            <span className={styles.text} style={{ flex: 1 }}>
              <span className={styles.name}><span className={`skel ${styles.bar}`} style={{ width: w }} /></span>
              <span className={styles.detail}><span className={`skel ${styles.bar}`} style={{ width: "80%" }} /></span>
            </span>
            <span className={`skel ${styles.bar}`} style={{ width: 44 }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
