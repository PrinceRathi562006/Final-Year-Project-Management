import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { axiosInstance } from "../../lib/axios";
import { updateProjectDeadline } from "./projectSlice";

const errorMessage = (error, fallback) => error.response?.data?.message || error.message || fallback;

export const fetchTeacherDashboard = createAsyncThunk("teacher/fetchDashboard", async (_, thunkAPI) => {
  try {
    const response = await axiosInstance.get("/teacher/dashboard");
    return response.data.data || {};
  } catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not load your faculty dashboard.")); }
});

export const fetchAssignedStudents = createAsyncThunk("teacher/fetchAssignedStudents", async (_, thunkAPI) => {
  try {
    const response = await axiosInstance.get("/teacher/students");
    return response.data.data?.students || [];
  } catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not load your assigned students.")); }
});

export const fetchTeacherFiles = createAsyncThunk("teacher/fetchFiles", async (_, thunkAPI) => {
  try {
    const response = await axiosInstance.get("/teacher/files");
    return response.data.data?.files || [];
  } catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not load project files.")); }
});

export const fetchTeacherRequests = createAsyncThunk("teacher/fetchRequests", async (_, thunkAPI) => {
  try {
    const response = await axiosInstance.get("/teacher/requests");
    return response.data.data?.requests || [];
  } catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not load requests.")); }
});

export const fetchTeacherRequestHistory = createAsyncThunk("teacher/fetchRequestHistory", async (_, thunkAPI) => {
  try {
    const response = await axiosInstance.get("/teacher/requests/history");
    return response.data.data?.requests || [];
  } catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not load request history.")); }
});

export const respondToTeacherRequest = createAsyncThunk("teacher/respondToRequest", async ({ requestId, action }, thunkAPI) => {
  try {
    const response = await axiosInstance.patch(`/teacher/requests/${encodeURIComponent(requestId)}`, { action });
    return { requestId, request: response.data.data?.request, action };
  } catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not update this request.")); }
});

export const addTeacherProjectFeedback = createAsyncThunk("teacher/addProjectFeedback", async ({ projectId, title, message, type }, thunkAPI) => {
  try {
    const response = await axiosInstance.post(`/teacher/projects/${encodeURIComponent(projectId)}/feedback`, { title, message, type });
    return { projectId, feedback: response.data.data?.feedback };
  } catch (error) {
    return thunkAPI.rejectWithValue(errorMessage(error, "Could not share feedback."));
  }
});

const teacherSlice = createSlice({
  name: "teacher",
  initialState: { assignedStudents: [], files: [], filesLoading: false, filesError: null, pendingRequests: [], requestHistory: [], historyLoading: false, historyError: null, dashboardStats: {}, dashboardStudents: [], dashboardProjects: [], upcomingDeadlines: [], dashboardLoading: false, dashboardError: null, rosterStudents: [], rosterLoading: false, rosterError: null, loading: false, error: null, requestsLoading: false, requestsError: null, requestActionId: null },
  reducers: {},
  extraReducers: (builder) => builder
    .addCase(fetchAssignedStudents.pending, (state) => { state.rosterLoading = true; state.rosterError = null; })
    .addCase(fetchAssignedStudents.fulfilled, (state, action) => { state.rosterLoading = false; state.rosterStudents = action.payload; })
    .addCase(fetchAssignedStudents.rejected, (state, action) => { state.rosterLoading = false; state.rosterError = action.payload || "Could not load your assigned students."; })
    .addCase(fetchTeacherFiles.pending, (state) => { state.filesLoading = true; state.filesError = null; })
    .addCase(fetchTeacherFiles.fulfilled, (state, action) => { state.filesLoading = false; state.files = action.payload; })
    .addCase(fetchTeacherFiles.rejected, (state, action) => { state.filesLoading = false; state.filesError = action.payload || "Could not load project files."; })
    .addCase(fetchTeacherDashboard.pending, (state) => { state.dashboardLoading = true; state.dashboardError = null; })
    .addCase(fetchTeacherDashboard.fulfilled, (state, action) => { state.dashboardLoading = false; state.dashboardStats = action.payload.stats || {}; state.dashboardStudents = action.payload.students || []; state.dashboardProjects = action.payload.projects || []; state.upcomingDeadlines = action.payload.upcomingDeadlines || []; })
    .addCase(fetchTeacherDashboard.rejected, (state, action) => { state.dashboardLoading = false; state.dashboardError = action.payload || "Could not load your faculty dashboard."; })
    .addCase(fetchTeacherRequests.pending, (state) => { state.requestsLoading = true; state.requestsError = null; })
    .addCase(fetchTeacherRequests.fulfilled, (state, action) => { state.requestsLoading = false; state.pendingRequests = action.payload; })
    .addCase(fetchTeacherRequests.rejected, (state, action) => { state.requestsLoading = false; state.requestsError = action.payload || "Could not load requests."; })
    .addCase(fetchTeacherRequestHistory.pending, (state) => { state.historyLoading = true; state.historyError = null; })
    .addCase(fetchTeacherRequestHistory.fulfilled, (state, action) => { state.historyLoading = false; state.requestHistory = action.payload; })
    .addCase(fetchTeacherRequestHistory.rejected, (state, action) => { state.historyLoading = false; state.historyError = action.payload || "Could not load request history."; })
    .addCase(respondToTeacherRequest.pending, (state, action) => { state.requestActionId = action.meta.arg.requestId; })
    .addCase(respondToTeacherRequest.fulfilled, (state, action) => { state.requestActionId = null; state.pendingRequests = state.pendingRequests.filter((request) => request._id !== action.payload.requestId && request.student?._id !== action.payload.request?.student?._id); })
    .addCase(respondToTeacherRequest.rejected, (state, action) => { state.requestActionId = null; state.requestsError = action.payload || "Could not update this request."; })
    .addCase(updateProjectDeadline.fulfilled, (state, action) => {
      state.rosterStudents = state.rosterStudents.map((student) => student.project?._id === action.payload._id
        ? { ...student, project: { ...student.project, deadline: action.payload.deadline } }
        : student);
      state.dashboardProjects = state.dashboardProjects.map((project) => project._id === action.payload._id ? { ...project, deadline: action.payload.deadline } : project);
      state.upcomingDeadlines = state.upcomingDeadlines.map((project) => project._id === action.payload._id ? { ...project, deadline: action.payload.deadline } : project).filter((project) => project.deadline && new Date(project.deadline) >= new Date());
    })
    .addCase(addTeacherProjectFeedback.fulfilled, (state, action) => {
      state.rosterStudents = state.rosterStudents.map((student) => student.project?._id === action.payload.projectId
        ? { ...student, project: { ...student.project, feedbackCount: (student.project.feedbackCount || 0) + 1, latestFeedback: action.payload.feedback } }
        : student);
    }),
});

export default teacherSlice.reducer;
