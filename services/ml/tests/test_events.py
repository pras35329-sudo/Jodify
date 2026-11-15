"""Tests for Phase 11: interest clustering + event recommendation (F14)."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import clustering  # noqa: E402
import events_reco  # noqa: E402


def test_clustering_groups_similar_tastes():
    # Two clear groups: outdoorsy vs artsy.
    users = []
    for i in range(10):
        users.append({"id": f"out{i}", "interests": ["trekking", "cycling", "running"]})
    for i in range(10):
        users.append({"id": f"art{i}", "interests": ["painting", "poetry", "films"]})
    res = clustering.cluster_users(users)
    assert res["k"] >= 2
    labels = res["labels"]
    out_labels = {labels[f"out{i}"] for i in range(10)}
    art_labels = {labels[f"art{i}"] for i in range(10)}
    # Each group should be internally consistent and distinct from the other.
    assert len(out_labels) == 1 and len(art_labels) == 1
    assert out_labels != art_labels


def test_clustering_handles_tiny_input():
    res = clustering.cluster_users([{"id": "a", "interests": ["x"]}])
    assert res["k"] == 1


def test_event_reco_prefers_city_and_shared_interests():
    events = [
        {"id": "e1", "city": "Pune", "category": "trek"},
        {"id": "e2", "city": "Delhi", "category": "book_club"},
    ]
    attendees = {"e1": ["u2"], "e2": ["u3"]}
    interests = {"me": ["trekking"], "u2": ["trekking", "cycling"], "u3": ["cooking"]}
    clusters = {"me": 0, "u2": 0, "u3": 1}
    recs = events_reco.recommend(
        interests["me"], "Pune", 0, events, attendees, interests, clusters
    )
    assert recs[0]["event_id"] == "e1"
    assert recs[0]["score"] > recs[1]["score"]
    assert "Pune" in recs[0]["reason"]
