/** One customer's SHAP explanation as produced by backend pipeline.run_pipeline. */
export interface CustomerShapRow {
  index: number;
  customer: Record<string, string | number | boolean | null>;
  probability: number;
  prediction: number;
  risk_level: string;
  threshold_used: number;
  shap_values: Record<string, number>;
}

export interface CustomerFeatures {
  gender: string;
  SeniorCitizen: number;
  Partner: string;
  Dependents: string;
  tenure: number;
  PhoneService: string;
  MultipleLines: string;
  InternetService: string;
  OnlineSecurity: string;
  OnlineBackup: string;
  DeviceProtection: string;
  TechSupport: string;
  StreamingTV: string;
  StreamingMovies: string;
  Contract: string;
  PaperlessBilling: string;
  PaymentMethod: string;
  MonthlyCharges: number;
  TotalCharges: number;
}

/** One model on its calibrated out-of-fold predictions, never on test data (DEC-022). */
export interface ModelMetric {
  name: string;
  status: "Selected" | "Runner-up" | "Evaluated" | string;
  basis?: "validation_oof" | string;

  /** Log loss of the calibrated probabilities: the figure models are ranked by. Lower is better. */
  log_loss_mean: number;
  log_loss_std: number;

  /** ROC-AUC of every fold, over all repeats of the cross-validation. */
  cv_scores: number[];
  cv_mean: number;
  cv_std: number;

  /** The break-even threshold and what contacting everybody above it earns. */
  threshold: number;
  profit: number;
  contacted_share: number;

  /** Largest difference between predicted and actual churn rate over ten groups. */
  max_calibration_gap: number;
}

export const DEFAULT_CUSTOMER_FEATURES: CustomerFeatures = {
  gender: 'Female',
  SeniorCitizen: 0,
  Partner: 'Yes',
  Dependents: 'No',
  tenure: 12,
  PhoneService: 'Yes',
  MultipleLines: 'No',
  InternetService: 'Fiber optic',
  OnlineSecurity: 'No',
  OnlineBackup: 'No',
  DeviceProtection: 'No',
  TechSupport: 'No',
  StreamingTV: 'No',
  StreamingMovies: 'No',
  Contract: 'Month-to-month',
  PaperlessBilling: 'Yes',
  PaymentMethod: 'Electronic check',
  MonthlyCharges: 70.35,
  TotalCharges: 844.20,
};

export const FEATURE_OPTIONS: Record<string, string[]> = {
  gender: ['Male', 'Female'],
  Partner: ['Yes', 'No'],
  Dependents: ['Yes', 'No'],
  PhoneService: ['Yes', 'No'],
  MultipleLines: ['Yes', 'No', 'No phone service'],
  InternetService: ['DSL', 'Fiber optic', 'No'],
  OnlineSecurity: ['Yes', 'No', 'No internet service'],
  OnlineBackup: ['Yes', 'No', 'No internet service'],
  DeviceProtection: ['Yes', 'No', 'No internet service'],
  TechSupport: ['Yes', 'No', 'No internet service'],
  StreamingTV: ['Yes', 'No', 'No internet service'],
  StreamingMovies: ['Yes', 'No', 'No internet service'],
  Contract: ['Month-to-month', 'One year', 'Two year'],
  PaperlessBilling: ['Yes', 'No'],
  PaymentMethod: ['Electronic check', 'Mailed check', 'Bank transfer (automatic)', 'Credit card (automatic)'],
};
