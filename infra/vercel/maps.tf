# 프로덕션 지도 브라우저 키(지도 프로젝트). 브라우저로 나가는 공개 값이라 상태에 있어도 된다.
# 서버 키("Maps Platform API Key")는 비밀이라 콘솔에서 만들고, 값은 보관함에 둔다(secrets.tf).
import {
  to = google_apikeys_key.browser
  id = "projects/${var.maps_project_id}/locations/global/keys/e68c9682-59f4-44fa-898a-1bf48f91fd51"
}

resource "google_apikeys_key" "browser" {
  provider     = google.maps
  name         = "e68c9682-59f4-44fa-898a-1bf48f91fd51"
  display_name = "trip-planner 운영 브라우저"

  restrictions {
    browser_key_restrictions {
      allowed_referrers = ["${var.production_url}/*"]
    }
    # Maps JavaScript API, Places API (New), Geocoding API
    api_targets {
      service = "maps-backend.googleapis.com"
    }
    api_targets {
      service = "places.googleapis.com"
    }
    api_targets {
      service = "geocoding-backend.googleapis.com"
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}
