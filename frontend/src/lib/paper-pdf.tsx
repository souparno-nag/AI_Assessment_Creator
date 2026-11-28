import { Document, Font, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import {
  DIFFICULTY_LABELS,
  answerKeyFileName,
  classHeading,
  formatDuration,
  pdfFileName,
  sectionStartNumbers,
  type Difficulty,
  type Paper
} from "./paper";

export type PaperMeta = {
  title: string;
  subject: string;
  /** In `classPhrase` wording, e.g. "Class 9". */
  className: string;
  /** Left out of the header when empty. */
  schoolName: string;
  /** The time allowed, or `null` to leave it out. */
  durationMinutes: number | null;
};

const OPTION_LETTERS = "abcdefgh";

/** The difficulty tokens from `tailwind.config.ts`: green, amber and red. */
export const DIFFICULTY_COLORS: Record<Difficulty, string> = {
  easy: "#1C6B45",
  moderate: "#845400",
  hard: "#A8161B"
};

/** How many of the meter's three bars each level fills, as the page's signal-bars icons. */
export const DIFFICULTY_BARS: Record<Difficulty, number> = {
  easy: 1,
  moderate: 2,
  hard: 3
};
/** The bars a level doesn't fill. */
export const METER_EMPTY_COLOR = "#D9D6E6";
const METER_BAR_HEIGHTS = [4, 6, 8];

/**
 * The PDF's built-in fonts only cover basic Latin, so √, π, ∠, ≤, ² and Greek letters
 * dropped out of maths and science papers. DejaVu Sans (public/fonts, permissive licence)
 * covers them. The files are fetched only when a PDF is made.
 */
export const PDF_FONT_FAMILY = "DejaVu Sans";
let registeredFontBase: string | null = null;

/** Registers the embedded font once; `base` is a URL path in the browser or a folder in Node. */
export function registerPdfFonts(base = "/fonts") {
  if (registeredFontBase === base) {
    return;
  }

  registeredFontBase = base;
  Font.register({
    family: PDF_FONT_FAMILY,
    fonts: [
      { src: `${base}/DejaVuSans.ttf`, fontWeight: "normal" },
      { src: `${base}/DejaVuSans-Bold.ttf`, fontWeight: "bold" }
    ]
  });
}
const STUDENT_FIELDS = ["Name", "Roll number", "Section"];

const styles = StyleSheet.create({
  page: { paddingTop: 48, paddingBottom: 60, paddingHorizontal: 52, fontFamily: PDF_FONT_FAMILY, fontSize: 10.5, color: "#1F1B36", lineHeight: 1.45 },
  school: { fontWeight: "bold", fontSize: 14, textAlign: "center", marginBottom: 6 },
  title: { fontWeight: "bold", fontSize: 19, textAlign: "center", marginBottom: 6 },
  meta: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", fontSize: 10.5, color: "#3E3A57" },
  metaItem: { marginHorizontal: 9 },
  rule: { borderBottomWidth: 1, borderBottomColor: "#C9C5DD", marginVertical: 12 },
  student: { flexDirection: "row", flexWrap: "wrap", marginBottom: 6 },
  field: { flexDirection: "row", alignItems: "flex-end", marginRight: 22, marginBottom: 6 },
  fieldLine: { width: 110, height: 12, marginLeft: 6, borderBottomWidth: 0.8, borderBottomColor: "#1F1B36" },
  section: { marginTop: 14 },
  sectionTitle: { fontWeight: "bold", fontSize: 13.5 },
  instructions: { fontSize: 10, color: "#625E7C", marginTop: 2 },
  questions: { marginTop: 8 },
  question: { flexDirection: "row", marginBottom: 9 },
  number: { width: 24 },
  body: { flex: 1 },
  option: { marginTop: 2, marginLeft: 4 },
  answer: { flexDirection: "row", marginBottom: 6 },
  noAnswer: { color: "#625E7C" },
  // Sits on the question's first line, with the meter centred on the label.
  side: { width: 100, alignSelf: "flex-start", flexDirection: "row", justifyContent: "flex-end", alignItems: "center" },
  sideText: { fontSize: 9.5, color: "#625E7C" },
  marksAfterLevel: { marginLeft: 8 },
  meter: { flexDirection: "row", alignItems: "flex-end", height: 8, marginRight: 3 },
  meterBar: { width: 2.2, marginLeft: 1, borderRadius: 0.5 },
  footer: { position: "absolute", bottom: 28, left: 52, right: 52, fontSize: 8.5, color: "#9A97B0", textAlign: "center" }
});

/** Three bars of rising height, the first 1, 2 or 3 filled in the level's colour. */
function DifficultyMeter({ level }: { level: Difficulty }) {
  return (
    <View style={styles.meter}>
      {METER_BAR_HEIGHTS.map((height, index) => (
        <View
          key={index}
          style={[
            styles.meterBar,
            { height, backgroundColor: index < DIFFICULTY_BARS[level] ? DIFFICULTY_COLORS[level] : METER_EMPTY_COLOR }
          ]}
        />
      ))}
    </View>
  );
}

/** School, title, then Subject, Class, Time allowed, Maximum marks and Questions, as on the page. */
function PaperHeader({ paper, meta, title }: { paper: Paper; meta: PaperMeta; title: string }) {
  const classLine = classHeading(meta.className);

  return (
    <>
      {meta.schoolName ? <Text style={styles.school}>{meta.schoolName}</Text> : null}
      <Text style={styles.title}>{title}</Text>
      <View style={styles.meta}>
        {meta.subject ? <Text style={styles.metaItem}>Subject: {meta.subject}</Text> : null}
        {meta.className ? (
          <Text style={styles.metaItem}>{classLine.label ? `${classLine.label}: ` : ""}{classLine.value}</Text>
        ) : null}
        {meta.durationMinutes !== null ? (
          <Text style={styles.metaItem}>Time allowed: {formatDuration(meta.durationMinutes)}</Text>
        ) : null}
        {paper.totalMarks !== null ? (
          <Text style={styles.metaItem}>Maximum marks: {paper.totalMarks}</Text>
        ) : null}
        <Text style={styles.metaItem}>Questions: {paper.totalQuestions}</Text>
      </View>
      <View style={styles.rule} />
    </>
  );
}

const documentSubject = (meta: PaperMeta) => [meta.subject, meta.className].filter(Boolean).join(", ");

export function PaperDocument({ paper, meta }: { paper: Paper; meta: PaperMeta }) {
  const starts = sectionStartNumbers(paper);

  return (
    <Document title={meta.title} author="Prashna" subject={documentSubject(meta)}>
      <Page size="A4" style={styles.page}>
        <PaperHeader paper={paper} meta={meta} title={meta.title} />
        <View style={styles.student}>
          {STUDENT_FIELDS.map((label) => (
            <View key={label} style={styles.field}>
              <Text>{label}</Text>
              <View style={styles.fieldLine} />
            </View>
          ))}
        </View>
        {paper.sections.map((section, sectionIndex) => (
          <View key={sectionIndex} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            {section.instructions ? <Text style={styles.instructions}>{section.instructions}</Text> : null}
            <View style={styles.questions}>
              {section.questions.map((question, questionIndex) => (
                <View key={questionIndex} style={styles.question} wrap={false}>
                  <Text style={styles.number}>{starts[sectionIndex] + questionIndex}.</Text>
                  <View style={styles.body}>
                    <Text>{question.text}</Text>
                    {question.options.map((option, optionIndex) => (
                      <Text key={optionIndex} style={styles.option}>
                        ({OPTION_LETTERS[optionIndex]}) {option}
                      </Text>
                    ))}
                  </View>
                  <View style={styles.side}>
                    {question.difficulty ? (
                      <>
                        <DifficultyMeter level={question.difficulty} />
                        <Text style={[styles.sideText, { color: DIFFICULTY_COLORS[question.difficulty] }]}>
                          {DIFFICULTY_LABELS[question.difficulty]}
                        </Text>
                      </>
                    ) : null}
                    {question.marks !== null ? (
                      <Text style={question.difficulty ? [styles.sideText, styles.marksAfterLevel] : styles.sideText}>
                        [{question.marks}]
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </View>
        ))}
        <Text
          style={styles.footer}
          fixed
          render={({ pageNumber, totalPages }) => `${meta.title}, page ${pageNumber} of ${totalPages}`}
        />
      </Page>
    </Document>
  );
}

/** The answers alone: the same header (without the student lines), then each section's answers. */
export function AnswerKeyDocument({ paper, meta }: { paper: Paper; meta: PaperMeta }) {
  const starts = sectionStartNumbers(paper);
  const title = answerKeyTitle(meta.title);

  return (
    <Document title={title} author="Prashna" subject={documentSubject(meta)}>
      <Page size="A4" style={styles.page}>
        <PaperHeader paper={paper} meta={meta} title={title} />
        {paper.sections.map((section, sectionIndex) => (
          <View key={sectionIndex} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <View style={styles.questions}>
              {section.questions.map((question, questionIndex) => (
                <View key={questionIndex} style={styles.answer} wrap={false}>
                  <Text style={styles.number}>{starts[sectionIndex] + questionIndex}.</Text>
                  <Text style={question.answer ? styles.body : [styles.body, styles.noAnswer]}>
                    {question.answer ?? "No answer given"}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ))}
        <Text
          style={styles.footer}
          fixed
          render={({ pageNumber, totalPages }) => `${title}, page ${pageNumber} of ${totalPages}`}
        />
      </Page>
    </Document>
  );
}

export const answerKeyTitle = (title: string) => `${title} — Answer key`;

async function save(document: React.ReactElement<React.ComponentProps<typeof Document>>, fileName: string) {
  registerPdfFonts();
  const blob = await pdf(document).toBlob();
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");

  link.href = url;
  link.download = fileName;
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Renders the question paper (never the answers) to a PDF in the browser and saves it. */
export async function downloadPaperPdf(paper: Paper, meta: PaperMeta) {
  await save(<PaperDocument paper={paper} meta={meta} />, pdfFileName(meta.title));
}

/** Renders the answer key to its own PDF and saves it. */
export async function downloadAnswerKeyPdf(paper: Paper, meta: PaperMeta) {
  await save(<AnswerKeyDocument paper={paper} meta={meta} />, answerKeyFileName(meta.title));
}
