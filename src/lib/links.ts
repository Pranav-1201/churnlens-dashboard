export const REPO_URL = "https://github.com/Pranav-1201/churnlens-dashboard";
export const LINKEDIN_URL = "https://www.linkedin.com/in/pranavupadhyay1201/";
export const EMAIL = "pranavupadhyay402@gmail.com";
export const DATA_URL = "https://github.com/IBM-Labs/telco-customer-churn-on-icp4d";

/** Addresses of the first interface, and the page that replaced each (DEC-024). */
export const OLD_ROUTES: Record<string, string> = {
  "/dashboard": "/decide",
  "/dashboard/threshold": "/decide",
  "/dashboard/business": "/decide",
  "/dashboard/settings": "/decide",
  "/dashboard/shap-single": "/customer",
  "/dashboard/comparison": "/evidence#choice",
  "/dashboard/cv-check": "/evidence#choice",
  "/dashboard/tuned-model": "/evidence#choice",
  "/dashboard/models/:modelId": "/evidence#choice",
  "/dashboard/final-summary": "/evidence#held-out",
  "/dashboard/shap-global": "/evidence#drivers",
  "/dashboard/optuna": "/evidence#experiments",
  "/dashboard/ann-training": "/evidence#experiments",
  "/dashboard/ann-eval": "/evidence#experiments",
  "/dashboard/data-overview": "/method#data",
  "/dashboard/eda": "/method#data",
  "/dashboard/cleaning": "/method#preparation",
  "/dashboard/features": "/method#preparation",
  "/dashboard/encoding": "/method#preparation",
  "/dashboard/split": "/method#protocol",
  "/dashboard/system-check": "/method",
  "/dashboard/model-saving": "/method",
};
