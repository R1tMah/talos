import styles from "./AddFoodSheet.module.css";

/**
 * Five placeholder rows, one per USDA result the list shows before See more, and the See more
 * button's place, so the sheet keeps its size while a search runs. Each bar sits in the same
 * text box as a real row's name and detail, so the rows come out as tall; on a phone the detail
 * takes two lines beside the source tag, as real details do.
 */
export function CatalogSkeleton() {
  return (
    <div className={styles.catalog} aria-hidden="true">
      <ul className={`card ${styles.list}`}>
        {["62%", "48%", "70%", "55%", "40%"].map((w) => (
          <li key={w}>
            <span className={styles.row}>
              <span className={styles.text} style={{ flex: 1 }}>
                <span className={styles.name}><span className={`skel ${styles.bar}`} style={{ width: w }} /></span>
                <span className={styles.detail}>
                  <span className={`skel ${styles.bar}`} style={{ width: "80%" }} />
                  <span className={styles.phoneLine}><span className={`skel ${styles.bar}`} style={{ width: "35%" }} /></span>
                </span>
              </span>
              <span className={`skel ${styles.bar}`} style={{ width: 150 }} />
            </span>
          </li>
        ))}
      </ul>
      <span className="btn btn-block skel">&nbsp;</span>
    </div>
  );
}
