import { useState, useEffect } from "react";
import PlatformIcon from "./PlatformIcon";
import ProfileForm from "./ProfileForm";

export default function ProfilesView({ onProfilesChanged }) {
  const [profiles, setProfiles] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingProfile, setEditingProfile] = useState(null);

  const loadProfiles = async () => {
    if (window.api) {
      const data = await window.api.getProfiles();
      setProfiles(data);
    }
  };

  useEffect(() => { loadProfiles(); }, []);

  const handleSave = async (profileData) => {
    if (window.api) {
      if (profileData.id) {
        await window.api.updateProfile(profileData.id, profileData);
      } else {
        await window.api.createProfile(profileData);
      }
      await loadProfiles();
      onProfilesChanged?.();
    }
    setShowForm(false);
    setEditingProfile(null);
  };

  const handleEdit = (profile) => {
    setEditingProfile(profile);
    setShowForm(true);
  };

  const handleToggleActive = async (profile) => {
    if (window.api) {
      await window.api.updateProfile(profile.id, { active: !profile.active });
      await loadProfiles();
      onProfilesChanged?.();
    }
  };

  const handleDelete = async (profile) => {
    if (window.api) {
      await window.api.deleteProfile(profile.id);
      await loadProfiles();
      onProfilesChanged?.();
    }
  };

  return (
    <div className="p-7">
      {/* Header */}
      <div className="flex justify-between items-center mb-5">
        <div>
          <h1 className="text-[22px] font-bold text-zinc-200 tracking-tight">Profiles</h1>
          <p className="text-[13px] text-zinc-500 mt-1">Configure job scanning keywords and preferences per resume</p>
        </div>
        {!showForm && (
          <button
            onClick={() => { setEditingProfile(null); setShowForm(true); }}
            className="px-3.5 py-[7px] rounded-lg border-none bg-green-500 text-black text-xs font-bold cursor-pointer"
          >
            + New Profile
          </button>
        )}
      </div>

      {/* Form or profile list */}
      {showForm ? (
        <ProfileForm onSave={handleSave} onCancel={() => { setShowForm(false); setEditingProfile(null); }} initialData={editingProfile} />
      ) : (
        <div className="grid gap-4">
          {profiles.length === 0 ? (
            <div className="bg-surface border border-border-custom rounded-[14px] p-8 text-center">
              <div className="text-sm text-zinc-600">No profiles configured yet</div>
              <div className="text-xs text-zinc-700 mt-1">Create a profile to start scanning for jobs</div>
            </div>
          ) : (
            profiles.map(profile => (
              <div key={profile.id} className="bg-surface border border-border-custom rounded-[14px] p-5 transition-all duration-150">
                {/* Profile header */}
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-[10px] bg-blue-400/15 flex items-center justify-center text-lg">
                      ◈
                    </div>
                    <div>
                      <div className="text-base font-bold text-zinc-200">{profile.name}</div>
                      <div className="text-xs text-zinc-500">
                        {profile.resume && (
                          <>
                            <button
                              onClick={() => window.api?.openFile(profile.resumePath)}
                              className="text-blue-400 hover:underline cursor-pointer bg-transparent border-none p-0 text-xs"
                            >
                              {profile.resume}
                            </button>
                            {" · "}
                          </>
                        )}
                        {profile.location || "No location"}
                        {profile.locationRadius ? ` (${profile.locationRadius}mi)` : ""}
                        {profile.jobTypes?.length > 0 && ` · ${profile.jobTypes.join(", ")}`}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      onClick={() => handleToggleActive(profile)}
                      className={`w-9 h-5 rounded-full p-[2px] cursor-pointer transition-all duration-200 ${profile.active ? "bg-green-500" : "bg-border-custom"}`}
                    >
                      <div className={`w-4 h-4 rounded-full bg-white transition-all duration-200 ${profile.active ? "translate-x-4" : "translate-x-0"}`} />
                    </div>
                    <button
                      onClick={() => handleEdit(profile)}
                      className="px-2.5 py-[5px] rounded-md border border-border-custom bg-transparent text-zinc-500 text-[11px] cursor-pointer hover:text-zinc-200 hover:border-border-light transition-colors"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDelete(profile)}
                      className="px-2.5 py-[5px] rounded-md border border-border-custom bg-transparent text-zinc-500 text-[11px] cursor-pointer hover:text-red-400 hover:border-red-400/50 transition-colors"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {/* Keywords */}
                {profile.keywords?.length > 0 && (
                  <div className="mb-3.5">
                    <div className="text-[11px] font-semibold text-zinc-600 mb-1.5 uppercase tracking-wide">Keywords</div>
                    <div className="flex flex-wrap gap-1.5">
                      {profile.keywords.map((k, i) => (
                        <span key={i} className="text-xs px-2.5 py-1 rounded-md bg-app-bg border border-border-custom text-zinc-200">{k}</span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Stats grid */}
                <div className="grid grid-cols-4 gap-3 mb-3.5">
                  <div>
                    <div className="text-[10px] text-zinc-600 uppercase tracking-wide mb-0.5">Salary Range</div>
                    <div className="text-[13px] font-semibold text-green-500">
                      {profile.salaryType === "hourly" && profile.hourlyMin
                        ? `$${profile.hourlyMin}/hr+`
                        : profile.salaryMin && profile.salaryMax
                          ? `$${profile.salaryMin / 1000}k – $${profile.salaryMax / 1000}k`
                          : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-600 uppercase tracking-wide mb-0.5">Job Type</div>
                    <div className="text-[13px] font-semibold text-zinc-200">{profile.jobTypes?.join(", ") || "—"}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-600 uppercase tracking-wide mb-0.5">Jobs Found</div>
                    <div className="text-[13px] font-semibold text-blue-400">{profile.jobsFound ?? 0}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-600 uppercase tracking-wide mb-0.5">Applied</div>
                    <div className="text-[13px] font-semibold text-green-500">{profile.applied ?? 0}</div>
                  </div>
                </div>

                {/* Platforms row */}
                {profile.platforms?.length > 0 && (
                  <div className="flex items-center gap-2">
                    <div className="text-[11px] font-semibold text-zinc-600 uppercase tracking-wide">Platforms:</div>
                    <div className="flex gap-1.5">
                      {profile.platforms.map((p, i) => <PlatformIcon key={i} platform={p} />)}
                    </div>
                    <div className="ml-auto flex items-center gap-1.5">
                      <span className="text-[11px] text-zinc-500">Auto-Apply</span>
                      <div className={`w-9 h-5 rounded-full p-[2px] cursor-pointer ${profile.autoApply ? "bg-green-500" : "bg-border-custom"}`}>
                        <div className={`w-4 h-4 rounded-full bg-white transition-all duration-200 ${profile.autoApply ? "translate-x-4" : "translate-x-0"}`} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
