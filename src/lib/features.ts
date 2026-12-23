/** Plain names for the 27 features the model uses. */
export const FEATURE_LABELS: Record<string, string> = {
  SeniorCitizen: "Senior citizen",
  tenure: "Months as a customer",
  MonthlyCharges: "Monthly charge",
  TotalCharges: "Total charged so far",
  Tenure_to_Charges: "Months relative to monthly charge",
  AvgMonthlyCharge: "Average charge per month",
  HighSpender: "Monthly charge above $80",
  ServiceCount: "Number of add-on services",
  LowEngagement: "Two or fewer add-on services",
  IsMonthToMonth: "Month-to-month contract",
  FiberUser: "Fibre-optic internet",
  gender: "Gender",
  Partner: "Partner",
  Dependents: "Dependents",
  PhoneService: "Phone service",
  MultipleLines: "Multiple lines",
  InternetService: "Internet service",
  OnlineSecurity: "Online security",
  OnlineBackup: "Online backup",
  DeviceProtection: "Device protection",
  TechSupport: "Tech support",
  StreamingTV: "Streaming TV",
  StreamingMovies: "Streaming films",
  Contract: "Contract",
  PaperlessBilling: "Paperless billing",
  PaymentMethod: "Payment method",
  TenureGroup: "Length of relationship, in four bands",
};

export const featureLabel = (name: string) => FEATURE_LABELS[name] ?? name;

/** Features added by backend/churn_intel/features.py::engineer_features, with its own formulas. */
export const ENGINEERED_FEATURES: [name: string, formula: string][] = [
  ["Tenure_to_Charges", "tenure / (MonthlyCharges + 1)"],
  ["TenureGroup", "tenure in bands: up to 12, 24, 48 and 72 months"],
  ["AvgMonthlyCharge", "TotalCharges / (tenure + 1)"],
  ["HighSpender", "MonthlyCharges > 80"],
  ["ServiceCount", "number of the six add-on services that are Yes"],
  ["LowEngagement", "ServiceCount <= 2"],
  ["IsMonthToMonth", "Contract is Month-to-month"],
  ["FiberUser", "InternetService is Fiber optic"],
];
