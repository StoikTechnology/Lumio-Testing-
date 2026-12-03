export type OtpMethod = "email" | "phone";
export type SocialProvider = "google" | "microsoft";
export type LoginMethod =
    | "Email OTP"
    | "Phone OTP"
    | "Google SSO"
    | "Microsoft SSO";

export interface RegisterDetails {
    firstName: string;
    lastName: string;
    email: string;
    mobile: string;
}

export interface OtpInfo {
    method: OtpMethod;
    dest: string;
    label: string;
    subtext: string;
    /** Present when the code verifies a new account. */
    register?: RegisterDetails;
}


