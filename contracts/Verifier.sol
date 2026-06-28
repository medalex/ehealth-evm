// SPDX-License-Identifier: GPL-3.0
/*
    Copyright 2021 0KIMS association.

    This file is generated with [snarkJS](https://github.com/iden3/snarkjs).

    snarkJS is a free software: you can redistribute it and/or modify it
    under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    snarkJS is distributed in the hope that it will be useful, but WITHOUT
    ANY WARRANTY; without even the implied warranty of MERCHANTABILITY
    or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public
    License for more details.

    You should have received a copy of the GNU General Public License
    along with snarkJS. If not, see <https://www.gnu.org/licenses/>.
*/

pragma solidity >=0.7.0 <0.9.0;

contract Groth16Verifier {
    // Scalar field size
    uint256 constant r    = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    // Base field size
    uint256 constant q   = 21888242871839275222246405745257275088696311157297823662689037894645226208583;

    // Verification Key data
    uint256 constant alphax  = 6054090115535826183773611057304019267015064001912973011044473189701917834449;
    uint256 constant alphay  = 13493640128920722549746413395515675804032763645593339646951707161650907824048;
    uint256 constant betax1  = 8328685998421284407116220344134733359988912399306500006059570556387173992843;
    uint256 constant betax2  = 5730107709478217468408807982644197300361200790511965188742483420174817106984;
    uint256 constant betay1  = 8743201484368879083196463458884636943711440075300531096434075887228115681546;
    uint256 constant betay2  = 3296360950134756088840791335783741208138397045048801701108757193569103728222;
    uint256 constant gammax1 = 11559732032986387107991004021392285783925812861821192530917403151452391805634;
    uint256 constant gammax2 = 10857046999023057135944570762232829481370756359578518086990519993285655852781;
    uint256 constant gammay1 = 4082367875863433681332203403145435568316851327593401208105741076214120093531;
    uint256 constant gammay2 = 8495653923123431417604973247489272438418190587263600148770280649306958101930;
    uint256 constant deltax1 = 5749987867376929611057400269072280133600429124235760601259826383898720679960;
    uint256 constant deltax2 = 1452929073645929525313318073051720327049234120642203044709698712308051618412;
    uint256 constant deltay1 = 3021012010386328920458458308164287845759410387259047790279639874814635816182;
    uint256 constant deltay2 = 4570107409913517816530653915857834585318481942382322574911827922580519818166;

    
    uint256 constant IC0x = 20016742915527835763898056252047317232858383327431269424485007266238178462664;
    uint256 constant IC0y = 8556303638722460261382792908100838400018742676691524377734995641218809950664;
    
    uint256 constant IC1x = 10746763571361340296432236121592353916956138137733894332278297390129523583944;
    uint256 constant IC1y = 19080591472691462481983752030270337721914682517213784250241075424331716970095;
    
    uint256 constant IC2x = 3209332216334465779213200596168489945867036608232282736638536785194014154328;
    uint256 constant IC2y = 209217275458902124993042146977420741173261742830182975050617767637214127495;
    
    uint256 constant IC3x = 16189881720685793571349787640028827071868087572984469536464834561437481579256;
    uint256 constant IC3y = 4370934237374314242789268638284892610985411578888518254885088968037293788743;
    
    uint256 constant IC4x = 6490058854446014849705332626393076774368904169405420959037497595670831943264;
    uint256 constant IC4y = 10818361594265555670916028438198681286965125945228832587192106841387945276674;
    
    uint256 constant IC5x = 4901471401379625334008671344259869955655360456790744926764297401348556335305;
    uint256 constant IC5y = 2161348855892987459699580654984905699710049020258345932043534570179572457603;
    
    uint256 constant IC6x = 4109071008936193635252676947466553274983743128541746781745811248805564673481;
    uint256 constant IC6y = 15491049781976530725633891257863515936293134092277892436309179257214132401144;
    
    uint256 constant IC7x = 16944145615167055292230545725932383946958662108708468683365135734840765558966;
    uint256 constant IC7y = 20229248221444654238781593988474797945059603638505909464845408615537288523246;
    
    uint256 constant IC8x = 5334965098056772038798461077736612082668644801444784227496401450096938743053;
    uint256 constant IC8y = 7899938473947186639275332369300762675737725358174636433838333086534017884492;
    
    uint256 constant IC9x = 3099149127945316761464003489389231630993958917186996870834350800072022725853;
    uint256 constant IC9y = 21318207599312888384140224413761770376755124986172496081520765242010135106784;
    
    uint256 constant IC10x = 8974106412617725076695596644690847292896429668630585703998920342884232967548;
    uint256 constant IC10y = 11870463666708694051653971714402575342696569296398469310903282386468755130147;
    
    uint256 constant IC11x = 7917950549474487431609351220087394731417410991516313233102703535041163575139;
    uint256 constant IC11y = 7815564146964885128260703751933896952592207694662722843000164908107581245523;
    
    uint256 constant IC12x = 13648785566908654123824087335878254370325825233866617038599688729912449606463;
    uint256 constant IC12y = 16969673467295904993713323376467502668591350997639328610276998335363276857628;
    
    uint256 constant IC13x = 2207453369832602068774581296263630847379397827603368376227195045065600655361;
    uint256 constant IC13y = 20075449619782434944657006274778525734552349047885855476485106626886314275203;
    
    uint256 constant IC14x = 18111939874784686964992067530077123642711672724260180864782377140204365121023;
    uint256 constant IC14y = 17674424136380253399963864906131937567371178435310609420011879378203144004582;
    
    uint256 constant IC15x = 13644725249382361196394759832482221046564826331254249943549167804556371154035;
    uint256 constant IC15y = 12744406788385328274487414067059196028556191174408173635258318334843386342918;
    
    uint256 constant IC16x = 20426872287100631065375536159363839718064690480846213034664732986363480697310;
    uint256 constant IC16y = 10205065841092427773524964866948477200406894619426400399751360562337920802189;
    
    uint256 constant IC17x = 6696490913274614266655609370336943603286033780427963290810279103146988026705;
    uint256 constant IC17y = 11746251815741162620973677575948245368259717381874339135542223604633556721821;
    
    uint256 constant IC18x = 10785196283728602168832104701996200522541566404415788685174333689688315242727;
    uint256 constant IC18y = 3263975121399237371382646379160390631830879216784163468678476461665968752500;
    
    uint256 constant IC19x = 552755349125777371523734512183688012116827647976729262243296347553504040753;
    uint256 constant IC19y = 387965289969473008085351011609111159341745077527699392814706685953249373273;
    
    uint256 constant IC20x = 10724887065482799979229773275730516621881211338003214575600092008292380436920;
    uint256 constant IC20y = 4179187527364089671381395203826770923565580471125257930046967468540076026362;
    
 
    // Memory data
    uint16 constant pVk = 0;
    uint16 constant pPairing = 128;

    uint16 constant pLastMem = 896;

    function verifyProof(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[20] calldata _pubSignals) public view returns (bool) {
        assembly {
            function checkField(v) {
                if iszero(lt(v, r)) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }
            
            // G1 function to multiply a G1 value(x,y) to value in an address
            function g1_mulAccC(pR, x, y, s) {
                let success
                let mIn := mload(0x40)
                mstore(mIn, x)
                mstore(add(mIn, 32), y)
                mstore(add(mIn, 64), s)

                success := staticcall(sub(gas(), 2000), 7, mIn, 96, mIn, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }

                mstore(add(mIn, 64), mload(pR))
                mstore(add(mIn, 96), mload(add(pR, 32)))

                success := staticcall(sub(gas(), 2000), 6, mIn, 128, pR, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }

            function checkPairing(pA, pB, pC, pubSignals, pMem) -> isOk {
                let _pPairing := add(pMem, pPairing)
                let _pVk := add(pMem, pVk)

                mstore(_pVk, IC0x)
                mstore(add(_pVk, 32), IC0y)

                // Compute the linear combination vk_x
                
                g1_mulAccC(_pVk, IC1x, IC1y, calldataload(add(pubSignals, 0)))
                
                g1_mulAccC(_pVk, IC2x, IC2y, calldataload(add(pubSignals, 32)))
                
                g1_mulAccC(_pVk, IC3x, IC3y, calldataload(add(pubSignals, 64)))
                
                g1_mulAccC(_pVk, IC4x, IC4y, calldataload(add(pubSignals, 96)))
                
                g1_mulAccC(_pVk, IC5x, IC5y, calldataload(add(pubSignals, 128)))
                
                g1_mulAccC(_pVk, IC6x, IC6y, calldataload(add(pubSignals, 160)))
                
                g1_mulAccC(_pVk, IC7x, IC7y, calldataload(add(pubSignals, 192)))
                
                g1_mulAccC(_pVk, IC8x, IC8y, calldataload(add(pubSignals, 224)))
                
                g1_mulAccC(_pVk, IC9x, IC9y, calldataload(add(pubSignals, 256)))
                
                g1_mulAccC(_pVk, IC10x, IC10y, calldataload(add(pubSignals, 288)))
                
                g1_mulAccC(_pVk, IC11x, IC11y, calldataload(add(pubSignals, 320)))
                
                g1_mulAccC(_pVk, IC12x, IC12y, calldataload(add(pubSignals, 352)))
                
                g1_mulAccC(_pVk, IC13x, IC13y, calldataload(add(pubSignals, 384)))
                
                g1_mulAccC(_pVk, IC14x, IC14y, calldataload(add(pubSignals, 416)))
                
                g1_mulAccC(_pVk, IC15x, IC15y, calldataload(add(pubSignals, 448)))
                
                g1_mulAccC(_pVk, IC16x, IC16y, calldataload(add(pubSignals, 480)))
                
                g1_mulAccC(_pVk, IC17x, IC17y, calldataload(add(pubSignals, 512)))
                
                g1_mulAccC(_pVk, IC18x, IC18y, calldataload(add(pubSignals, 544)))
                
                g1_mulAccC(_pVk, IC19x, IC19y, calldataload(add(pubSignals, 576)))
                
                g1_mulAccC(_pVk, IC20x, IC20y, calldataload(add(pubSignals, 608)))
                

                // -A
                mstore(_pPairing, calldataload(pA))
                mstore(add(_pPairing, 32), mod(sub(q, calldataload(add(pA, 32))), q))

                // B
                mstore(add(_pPairing, 64), calldataload(pB))
                mstore(add(_pPairing, 96), calldataload(add(pB, 32)))
                mstore(add(_pPairing, 128), calldataload(add(pB, 64)))
                mstore(add(_pPairing, 160), calldataload(add(pB, 96)))

                // alpha1
                mstore(add(_pPairing, 192), alphax)
                mstore(add(_pPairing, 224), alphay)

                // beta2
                mstore(add(_pPairing, 256), betax1)
                mstore(add(_pPairing, 288), betax2)
                mstore(add(_pPairing, 320), betay1)
                mstore(add(_pPairing, 352), betay2)

                // vk_x
                mstore(add(_pPairing, 384), mload(add(pMem, pVk)))
                mstore(add(_pPairing, 416), mload(add(pMem, add(pVk, 32))))


                // gamma2
                mstore(add(_pPairing, 448), gammax1)
                mstore(add(_pPairing, 480), gammax2)
                mstore(add(_pPairing, 512), gammay1)
                mstore(add(_pPairing, 544), gammay2)

                // C
                mstore(add(_pPairing, 576), calldataload(pC))
                mstore(add(_pPairing, 608), calldataload(add(pC, 32)))

                // delta2
                mstore(add(_pPairing, 640), deltax1)
                mstore(add(_pPairing, 672), deltax2)
                mstore(add(_pPairing, 704), deltay1)
                mstore(add(_pPairing, 736), deltay2)


                let success := staticcall(sub(gas(), 2000), 8, _pPairing, 768, _pPairing, 0x20)

                isOk := and(success, mload(_pPairing))
            }

            let pMem := mload(0x40)
            mstore(0x40, add(pMem, pLastMem))

            // Validate that all evaluations ∈ F
            
            checkField(calldataload(add(_pubSignals, 0)))
            
            checkField(calldataload(add(_pubSignals, 32)))
            
            checkField(calldataload(add(_pubSignals, 64)))
            
            checkField(calldataload(add(_pubSignals, 96)))
            
            checkField(calldataload(add(_pubSignals, 128)))
            
            checkField(calldataload(add(_pubSignals, 160)))
            
            checkField(calldataload(add(_pubSignals, 192)))
            
            checkField(calldataload(add(_pubSignals, 224)))
            
            checkField(calldataload(add(_pubSignals, 256)))
            
            checkField(calldataload(add(_pubSignals, 288)))
            
            checkField(calldataload(add(_pubSignals, 320)))
            
            checkField(calldataload(add(_pubSignals, 352)))
            
            checkField(calldataload(add(_pubSignals, 384)))
            
            checkField(calldataload(add(_pubSignals, 416)))
            
            checkField(calldataload(add(_pubSignals, 448)))
            
            checkField(calldataload(add(_pubSignals, 480)))
            
            checkField(calldataload(add(_pubSignals, 512)))
            
            checkField(calldataload(add(_pubSignals, 544)))
            
            checkField(calldataload(add(_pubSignals, 576)))
            
            checkField(calldataload(add(_pubSignals, 608)))
            

            // Validate all evaluations
            let isValid := checkPairing(_pA, _pB, _pC, _pubSignals, pMem)

            mstore(0, isValid)
             return(0, 0x20)
         }
     }
 }
