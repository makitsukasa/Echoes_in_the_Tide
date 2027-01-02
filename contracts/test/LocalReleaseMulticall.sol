// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
/// @notice Test fixture for the legacy reader on an isolated local EVM.
/// Never deploy or configure this as a production Multicall3.
contract LocalReleaseMulticall {
    struct Call3 { address target; bool allowFailure; bytes callData; }
    struct Result { bool success; bytes returnData; }
    function aggregate3(Call3[] calldata calls) external payable returns (Result[] memory results) {
        results = new Result[](calls.length);
        for (uint256 i; i < calls.length; ++i) {
            (bool success, bytes memory data) = calls[i].target.call(calls[i].callData);
            if (!success && !calls[i].allowFailure) revert("fixture call failed");
            results[i] = Result(success, data);
        }
    }
}
