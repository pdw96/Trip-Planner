# 비밀이 아닌 것만 낸다. 시험 브라우저 키(key_string)는 내지 않는다(Vercel 환경 변수로 바로 넘어간다).
output "staging_url" {
  description = "시험 서버 주소"
  value       = "https://${var.staging_domain}"
}

output "wif_provider_name" {
  description = "시험용 WIF provider 자원 이름(GCP_WIF_AUDIENCE 의 // 뒤와 같다)"
  value       = google_iam_workload_identity_pool_provider.vercel_staging.name
}
