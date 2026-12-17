/**
 * Hợp đồng dữ liệu giữa giao diện FruitGrade AI và backend FastAPI (app/api_v1.py).
 * Giao diện viết bằng JavaScript thuần (ES modules) để chạy không cần build;
 * file này mô tả kiểu dữ liệu bằng TypeScript cho tài liệu và cho editor (VS Code đọc qua JSDoc @typedef import).
 * Quy ước: null = không có dữ liệu (KHÔNG thay bằng 0 hoặc số đo giả).
 */

export type FruitType = "apple" | "tomato" | "mango" | "banana";
export type CommercialGrade = "A" | "B" | "C";
export type QualityGrade = "grade1" | "grade2" | "grade3";
export type SizeClass = "small" | "medium" | "large";

export interface GradeReason {
  criterion: string;
  /** true = đạt, false = không đạt, null = không xét / không có dữ liệu */
  passed: boolean | null;
  detail: string;
}

export interface FruitObject {
  id: string;
  fruit_type: FruitType;
  /** Độ tin cậy nhận diện loại quả 0–1 (không phải điểm ngoại quan, không phải cấp thương mại) */
  confidence: number | null;
  class_probs: Record<FruitType, number> | null;
  /** [xMin, yMin, xMax, yMax] theo pixel ảnh gốc */
  bbox: [number, number, number, number] | null;
  /** Đa giác vùng quả [[x, y], ...] theo pixel ảnh gốc */
  segmentation_polygon: [number, number][] | null;
  /** true khi tìm thấy marker ArUco và tính được tỉ lệ mm/pixel */
  calibrated: boolean;
  measurement_mm: { length: number | null; width: number | null; diameter: number | null };
  size_class: SizeClass | null;
  appearance: {
    color: string | null;
    color_hex?: string | null;
    shape: string | null;
    aspect_ratio?: number | null;
    circularity?: number | null;
    /** Mô hình hiện tại không phân đoạn khuyết điểm -> luôn null */
    defect_percent: number | null;
  };
  /** Kết quả mô hình đánh giá chất lượng ngoại quan */
  quality: { grade: QualityGrade; confidence: number; probs: Record<QualityGrade, number> } | null;
  /** Cấp thương mại; null = chưa đủ dữ liệu để phân cấp */
  grade: CommercialGrade | null;
  grade_reasons: GradeReason[];
}

export interface AnalysisResult {
  id: string;
  created_at: string | null;
  model_id: string | null;
  inference_ms: number | null;
  image_width: number | null;
  image_height: number | null;
  /** Vật chuẩn: thẻ ngân hàng (ID-1, 85,6 × 53,98 mm) hoặc marker ArUco. */
  marker?: { detected: boolean; type?: "card" | "aruco" | null; size_mm: number | [number, number] | null;
             label?: string | null; px_per_mm?: number | null; corners: [number, number][] | null };
  objects: FruitObject[];
  warnings?: string[];
  /** true với kết quả minh họa của chế độ demo */
  demo?: boolean;
  saved_at?: string;
}

export interface AnalyzeOptions {
  model_id?: string;
  /** 0 = không dùng marker; bỏ trống = theo cấu hình máy chủ */
  reference_type?: "card" | "aruco" | "none";
  marker_size_mm?: number;
  grading_profile?: { min_confidence?: number; thresholds_mm?: Partial<Record<FruitType, [number, number]>> };
}

export interface ModelInfo {
  id: string;
  task: string;
  file: string;
  architecture: string | null;
  input_size: number | null;
  classes: string[];
  run: string | null;
  metrics: RunMetrics | null;
}

export interface RunMetrics {
  run: string;
  task: string; model: string; aug?: string; image_size?: number; seed?: number;
  n_classes: number; classes: string[]; params: number; file_mb: number;
  best_val_f1: number; test_acc: number; test_macro_f1: number; test_macro_f1_tta?: number;
  cpu_latency_ms: number; epochs_run?: number;
  history?: { epoch: number; phase: string; train_loss: number; val_loss: number; train_acc: number; val_acc: number; val_f1: number }[];
  per_class?: { class: string; precision: number; recall: number; f1: number; support: number }[];
  has_confusion: boolean;
}

export interface FruitGradeService {
  readonly demo: boolean;
  health(): Promise<{ status: string; demo: boolean; models: string[]; max_upload_mb: number }>;
  config(): Promise<unknown>;
  models(): Promise<{ models: ModelInfo[]; comparison: RunMetrics[]; dataset_split: unknown[] | null; demo?: boolean }>;
  analyze(image: Blob | { sample_id: string }, opts?: AnalyzeOptions): Promise<AnalysisResult>;
  history(): Promise<AnalysisResult[]>;
  save(result: AnalysisResult): Promise<AnalysisResult>;
  remove(id: string): Promise<void>;
  imageUrl(record: AnalysisResult): string;
}
