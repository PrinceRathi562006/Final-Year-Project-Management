import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
// import { createDeadline } from "./deadlineSlice";
import {toast} from "react-toastify";
import {axiosInstance} from "../../lib/axios"
import { getAllProjects } from "./projectSlice";

export const createStudent = createAsyncThunk("createStudent", async (data, thunkAPI) => {
  try {
    const res = await axiosInstance.post("/admin/create-student", data);
    toast.success(res.data.message || "Student Created Successfully");
    return res.data.data.user
  } catch (error){
    toast.error(
      error.response?.data?.message || "Failed to create Student"
    );
    return thunkAPI.rejectWithValue(error.message?.data?.message);
  }
});

export const updateStudent = createAsyncThunk("updateStudent", async ({id, data}, thunkAPI) => {
  try {
    const res = await axiosInstance.put(`/admin/update-student/${id}`, data);
    toast.success(res.data.message || "Student Updated Successfully");
    return res.data.data.user
  } catch (error){
    toast.error(
      error.response?.data?.message || "Failed to update Student"
    );
    return thunkAPI.rejectWithValue(error.message?.data?.message);
  }
});

export const deleteStudent = createAsyncThunk("deleteStudent", async (id, thunkAPI) => {
  try {
    const res = await axiosInstance.delete(`/admin/delete-student/${id}`);
    toast.success(res.data.message || "Student deleted Successfully");
    return id;
  } catch (error){
    toast.error(
      error.response?.data?.message || "Failed to delete Student"
    );
    return thunkAPI.rejectWithValue(error.message?.data?.message);
  }
});

export const createTeacher = createAsyncThunk("createTeacher", async (data, thunkAPI) => {
  try {
    const res = await axiosInstance.post("/admin/create-teacher", data);
    toast.success(res.data.message || "Teacher Created Successfully");
    return res.data.data.user
  } catch (error){
    toast.error(
      error.response?.data?.message || "Failed to create Teacher"
    );
    return thunkAPI.rejectWithValue(error.message?.data?.message);
  }
});

export const updateTeacher = createAsyncThunk("updateTeacher", async ({id, data}, thunkAPI) => {
  try {
    const res = await axiosInstance.put(`/admin/update-teacher/${id}`, data);
    toast.success(res.data.message || "Teacher Updated Successfully");
    return res.data.data.user
  } catch (error){
    toast.error(
      error.response?.data?.message || "Failed to update Teacher"
    );
    return thunkAPI.rejectWithValue(error.message?.data?.message);
  }
});

export const deleteTeacher = createAsyncThunk("deleteTeacher", async (id, thunkAPI) => {
  try {
    const res = await axiosInstance.delete(`/admin/delete-teacher/${id}`);
    toast.success(res.data.message || "Teacher deleted Successfully");
    return id;
  } catch (error){
    toast.error(
      error.response?.data?.message || "Failed to delete Teacher"
    );
    return thunkAPI.rejectWithValue(error.message?.data?.message);
  }
});

export const getAllUsers = createAsyncThunk("getAllUsers", async (id, thunkAPI) => {
  try {
    let page = 1;
    let result;
    const users = [];
    do {
      const res = await axiosInstance.get(`/admin/users`, { params: { page, limit: 100 } });
      result = res.data.data;
      users.push(...(result.users || []));
      page += 1;
    } while (page <= result.pages);
    return { ...result, users };
  } catch (error){
    toast.error(
      error.response?.data?.message || "Failed to fetch users"
    );
    return thunkAPI.rejectWithValue(error.message?.data?.message);
  }
});

export const getAdminDashboardStats = createAsyncThunk("getAdminDashboardStats", async (_, thunkAPI) => {
  try {
    const response = await axiosInstance.get("/admin/dashboard-stats");
    return response.data.data.stats;
  } catch (error) {
    return thunkAPI.rejectWithValue(error.response?.data?.message || "Could not load project office overview.");
  }
});

export const assignSupervisor = createAsyncThunk("assignSupervisor", async ({ studentId, supervisorId }, thunkAPI) => {
  try {
    const res = await axiosInstance.put(`/admin/assign-supervisor/${studentId}`, { supervisorId: supervisorId || null });
    toast.success(res.data.message || "Supervisor assignment updated");
    return res.data.data;
  } catch (error) {
    const message = error.response?.data?.message || "Failed to update supervisor assignment";
    toast.error(message);
    return thunkAPI.rejectWithValue(message);
  }
});

const adminSlice = createSlice({
  name: "admin",
  initialState: {
    projects: [],
    users: [],
    stats: null,
    loading: false,
    error: null,
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
    .addCase(createStudent.fulfilled, (state, action) => {
      if(state.users) state.users.unshift(action.payload);
    })
    .addCase(updateStudent.fulfilled, (state, action) => {
      if(state.users) {
        state.users = state.users.map((u) => u._id === action.payload._id ? {...u, ...action.payload} : u);
      }
    })
    .addCase(deleteStudent.fulfilled, (state, action) => {
      if(state.users) state.users = state.users.filter( (u) => u._id !== action.payload )
    })
    .addCase(getAllUsers.fulfilled, (state, action) => {
      state.users = action.payload.users;
    })
    .addCase(getAllProjects.fulfilled, (state, action) => {
      state.projects = action.payload;
    })
    .addCase(getAdminDashboardStats.fulfilled, (state, action) => {
      state.stats = action.payload;
    })
    .addCase(assignSupervisor.fulfilled, (state, action) => {
      const { student, teacher, previousTeacher } = action.payload;
      state.users = state.users.map((user) => {
        if (user._id === student._id) return { ...user, ...student };
        if (teacher && user._id === teacher._id) return { ...user, ...teacher };
        if (previousTeacher && user._id === previousTeacher._id) return { ...user, ...previousTeacher };
        return user;
      });
    })
    .addCase(createTeacher.fulfilled, (state, action) => {
      if(state.users) state.users.unshift(action.payload);
    })
    .addCase(updateTeacher.fulfilled, (state, action) => {
      if(state.users) {
        state.users = state.users.map((u) => u._id === action.payload._id ? {...u, ...action.payload} : u);
      }
    })
    .addCase(deleteTeacher.fulfilled, (state, action) => {
      if (state.users) {
        state.users = state.users
          .filter((user) => user._id !== action.payload)
          .map((user) => {
            const supervisorId = typeof user.supervisor === "object" ? user.supervisor?._id : user.supervisor;
            return supervisorId === action.payload ? { ...user, supervisor: null } : user;
          });
      }
    })
  }
});

export default adminSlice.reducer;
