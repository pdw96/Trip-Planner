-- Custom SQL migration file, put your code below! --
-- 0015(척추·잔뼈 데이터 옮기기)를 한 번 더 돈다(#104 설계 §5.10). #211 의 마이그레이션 적용과 새 배포 사이 몇 분 동안
-- 옛 코드가 만든 섞인 행(잔뼈의 모임 돈·남의 내 돈, 잔뼈의 장소 잇기, 잔뼈의 순서)을 고친다. 여러 번 돌아도 같은 결과다.
-- 뒤 마이그레이션(0019)이 이 모양을 거절하는 CHECK 를 건다.
-- 0) 주인 없는 개인 일정(주인도 함께하는 사람도 아닌 for_user_id)은 척추로
UPDATE schedule_items s SET for_user_id = NULL
FROM trips t
WHERE t.id = s.trip_id AND s.for_user_id IS NOT NULL AND s.for_user_id <> t.user_id
  AND NOT EXISTS (SELECT 1 FROM trip_members m WHERE m.trip_id = s.trip_id AND m.user_id = s.for_user_id);
--> statement-breakpoint
-- 1) 잔뼈에 붙은 돈 중 잔뼈 주인의 내 돈이 아닌 행(모임·남의 내 돈)은 일정 밖으로
UPDATE budget_items b
SET schedule_item_id = NULL,
    title = LEFT(COALESCE(NULLIF(s.title, ''), p.label, NULLIF(s.place, ''), '지운 일정'), 100),
    date = s.date, updated_at = now()
FROM schedule_items s LEFT JOIN places p ON p.id = s.place_id
WHERE b.schedule_item_id = s.id AND s.for_user_id IS NOT NULL
  AND b.owner_user_id IS DISTINCT FROM s.for_user_id;
--> statement-breakpoint
-- 2) 잔뼈가 이은 모두의 장소는 잔뼈 칸으로 복사하고 잇기를 끊는다(장소 행은 남김)
UPDATE schedule_items s
SET place_google_id = p.google_place_id, place_lat = p.lat, place_lng = p.lng,
    place_coords_fetched_at = p.coords_fetched_at, place = p.label, place_id = NULL
FROM places p
WHERE p.id = s.place_id AND s.for_user_id IS NOT NULL;
--> statement-breakpoint
-- 3) 잔뼈는 순서를 저장하지 않는다
UPDATE schedule_items SET position = NULL WHERE for_user_id IS NOT NULL AND position IS NOT NULL;