PY := python -X utf8

.PHONY: data render audio video check clean

data:
	cd data/src && $(PY) fetch_cities.py
	cd data/src && $(PY) add_municipalities.py
	cd data/src && $(PY) build_city_table.py
	cd data/src && $(PY) prepare_boundary.py
	cd data/src && $(PY) fetch_isochrone.py
	cd data/src && $(PY) build_ranking.py
	cd data/src && $(PY) fetch_multi_contours.py
	cd data/src && $(PY) process_multi_contours.py
	cd data/src && $(PY) build_shanghai_outline.py

audio:
	$(PY) script/build_script.py
	$(PY) script/build_bgm.py
	$(PY) script/tts.py
	$(PY) script/build_audio.py

video:
	cd video && npm run sync-data
	cd video && bash scripts/render-all.sh
	$(PY) video/scripts/assemble.py

# ---- v2（51 城全屏巡礼版）----
data-v2:
	cd data/src && $(PY) fetch_featured.py
	cd data/src && $(PY) build_time_fields.py
	cd data/src && $(PY) extract_osm_local.py
	cd data/src && $(PY) build_basemap.py

audio-v2:
	$(PY) script/build_script_v2.py
	$(PY) script/build_audio_v2.py

video-v2:
	cd video && npm run sync-data
	cd video && bash scripts/render-all-v2.sh
	$(PY) video/scripts/assemble_v2.py

render-v2: audio-v2 video-v2

check:
	cd data/src && $(PY) build_ranking.py
	grep -nE '[0-9]{2,}' script/script.md || true

clean:
	rm -rf video/out/scenes video/out/*.mp4 video/out/*.filter
